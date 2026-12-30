import { HttpStatus, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { PERMISSIONS, canRunReport, exportRequestSchema, type ExportView, type Locale, type ReportType } from "@arya-hms/shared";
import type { Prisma } from "@arya-hms/db";
import { z } from "zod";
import { AppError } from "../common/app-error";
import { ActivityService } from "../audit/activity.service";
import { NotificationsService } from "../notifications/notifications.service";
import { AuthContextService } from "../auth/auth-context.service";
import type { AuthUser } from "../auth/auth.types";
import { env } from "../config/env";
import { PrismaService } from "../prisma/prisma.service";
import { StorageService } from "../storage/storage.service";
import { reportToXlsx } from "./excel";
import { PdfRenderer } from "./pdf-renderer.service";
import { ReportsService } from "./reports.service";

interface JobParams {
  from: string;
  to: string;
  sessionId: string;
}

const MIME = { pdf: "application/pdf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } as const;

/**
 * Report exports run as background jobs (Part C1): the request only queues a row in report_exports; a worker in
 * the API process claims queued rows with FOR UPDATE SKIP LOCKED (so several API instances never take the same
 * job), builds the file, stores it privately and marks it completed. The client polls and downloads.
 */
@Injectable()
export class ExportsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ExportsService.name);
  private timer: NodeJS.Timeout | null = null;
  private busy = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly reports: ReportsService,
    private readonly pdf: PdfRenderer,
    private readonly storage: StorageService,
    private readonly activity: ActivityService,
    private readonly authContext: AuthContextService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    if (env.EXPORT_WORKER === "on") this.timer = setInterval(() => void this.tick(), 1500);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private view(r: Prisma.ReportExportGetPayload<object>, names: Map<string, string>): ExportView {
    const p = r.params as unknown as JobParams;
    return {
      id: r.id,
      type: r.reportType as ReportType,
      format: r.format,
      from: p.from,
      to: p.to,
      status: r.status,
      error: r.error,
      createdAt: r.createdAt.toISOString(),
      completedAt: r.completedAt?.toISOString() ?? null,
      requestedBy: names.get(r.requestedById) ?? null,
    };
  }

  private async names(ids: string[]) {
    const rows = await this.prisma.base.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, fullName: true } });
    return new Map(rows.map((u) => [u.id, u.fullName]));
  }

  async request(input: z.output<typeof exportRequestSchema>, user: AuthUser, locale: Locale): Promise<ExportView> {
    if (!canRunReport(input.type, user.permissions)) throw AppError.forbidden();
    const row = await this.prisma.base.reportExport.create({
      data: {
        clinicId: user.clinicId,
        requestedById: user.id,
        reportType: input.type,
        format: input.format,
        locale: input.locale ?? locale,
        params: { from: input.from, to: input.to, sessionId: user.sessionId } satisfies JobParams,
      },
    });
    setImmediate(() => void this.tick());
    return this.view(row, new Map([[user.id, user.fullName]]));
  }

  /** Your own exports; with audit.read, everyone's in the clinic. */
  async list(user: AuthUser): Promise<ExportView[]> {
    const rows = await this.prisma.base.reportExport.findMany({
      where: { clinicId: user.clinicId, ...(user.permissions.has(PERMISSIONS.AUDIT_READ) ? {} : { requestedById: user.id }) },
      orderBy: { createdAt: "desc" },
      take: 30,
    });
    const names = await this.names(rows.map((r) => r.requestedById));
    return rows.map((r) => this.view(r, names));
  }

  private async own(id: string, user: AuthUser) {
    const row = await this.prisma.base.reportExport.findFirst({ where: { id, clinicId: user.clinicId } });
    if (!row || (row.requestedById !== user.id && !user.permissions.has(PERMISSIONS.AUDIT_READ))) throw AppError.notFound();
    return row;
  }

  async get(id: string, user: AuthUser): Promise<ExportView> {
    const row = await this.own(id, user);
    return this.view(row, await this.names([row.requestedById]));
  }

  /** A link valid for 5 minutes; every download is written to the activity log. */
  async download(id: string, user: AuthUser): Promise<{ url: string; fileName: string }> {
    const row = await this.own(id, user);
    if (row.status !== "completed" || !row.storageKey) throw new AppError("CONFLICT", HttpStatus.CONFLICT, { status: row.status });
    const p = row.params as unknown as JobParams;
    const fileName = `${row.reportType}-${p.from}${p.to !== p.from ? `_${p.to}` : ""}.${row.format}`;
    const url = await this.storage.signedDownloadUrl(row.storageKey, fileName, 300);
    await this.activity.log({ clinicId: user.clinicId, actorId: user.id, action: "report.downloaded", entityType: "report_export", entityId: id, metadata: { type: row.reportType, format: row.format } });
    return { url, fileName };
  }

  // ───────────── Worker ─────────────

  /** Process queued jobs one after another (one at a time per API process). Public for tests. */
  async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      // A job that has been "running" for 15 minutes died with its process.
      await this.prisma.base.$executeRaw`
        UPDATE report_exports SET status = 'failed', error = 'timed_out', completed_at = now()
        WHERE status = 'running' AND created_at < now() - interval '15 minutes'`;
      for (;;) {
        const claimed = await this.prisma.base.$queryRaw<{ id: string }[]>`
          UPDATE report_exports SET status = 'running'
          WHERE id = (SELECT id FROM report_exports WHERE status = 'queued' ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
          RETURNING id`;
        if (!claimed[0]) break;
        await this.process(claimed[0].id);
      }
    } catch (err) {
      this.logger.warn(`Export worker: ${(err as Error).message}`);
    } finally {
      this.busy = false;
    }
  }

  private async process(id: string) {
    const job = await this.prisma.base.reportExport.findUniqueOrThrow({ where: { id } });
    const p = job.params as unknown as JobParams;
    try {
      // Permissions are checked again now, with the requester's current roles and a still-open session.
      const user = await this.authContext.load(job.requestedById, p.sessionId);
      if (!user || user.clinicId !== job.clinicId) throw new Error("session_ended");
      const type = job.reportType as ReportType;
      let body: Buffer;
      if (job.format === "xlsx") {
        const doc = await this.reports.run({ type, from: p.from, to: p.to }, user, job.locale);
        body = await reportToXlsx(doc);
      } else {
        const qs = new URLSearchParams({ type, from: p.from, to: p.to });
        body = await this.pdf.render(`/${job.locale}/admin/print/report?${qs}`, { id: user.id, clinicId: user.clinicId, sessionId: p.sessionId });
      }
      const key = `private/${job.clinicId}/exports/${id}.${job.format}`;
      await this.storage.put(key, body, MIME[job.format]);
      await this.prisma.base.reportExport.update({ where: { id }, data: { status: "completed", storageKey: key, completedAt: new Date(), error: null } });
      await this.notifications.notify({ clinicId: job.clinicId, userIds: [job.requestedById], type: "report.ready", params: { type, format: job.format }, entityType: "report_export", entityId: id });
      await this.activity.log({ clinicId: job.clinicId, actorId: job.requestedById, action: "report.exported", entityType: "report_export", entityId: id, metadata: { type, format: job.format } });
    } catch (err) {
      const code = err instanceof AppError ? err.code : (err as Error).message === "session_ended" ? "session_ended" : "failed";
      this.logger.warn(`Export ${id} failed: ${(err as Error).message}`);
      await this.prisma.base.reportExport.update({ where: { id }, data: { status: "failed", error: code, completedAt: new Date() } });
    }
  }
}
