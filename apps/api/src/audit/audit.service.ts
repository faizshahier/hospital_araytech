import { Injectable, Logger } from "@nestjs/common";
import type { Prisma } from "@arya-hms/db";
import { ClsService } from "nestjs-cls";
import type { AppClsStore } from "../context/cls";
import { PrismaService } from "../prisma/prisma.service";

export interface AuditEntry {
  clinicId: string;
  actorId?: string | null;
  action: "create" | "update" | "delete" | "view";
  entityType: string;
  entityId?: string | null;
  /**
   * What changed. For medical data this holds field NAMES only, never the clinical text itself:
   * the text is encrypted in its own table and must not leak into a plain-text log.
   */
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
}

/** Writes audit_logs (who did what to which record, including viewing medical records). Never throws into the caller. */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService<AppClsStore>,
  ) {}

  async record(entry: AuditEntry): Promise<void> {
    try {
      const active = this.cls.isActive();
      await this.prisma.base.auditLog.create({
        data: {
          clinicId: entry.clinicId,
          actorId: entry.actorId ?? null,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId ?? null,
          before: entry.before ?? undefined,
          after: entry.after ?? undefined,
          ip: (active ? this.cls.get("ip") : undefined) ?? null,
          userAgent: (active ? this.cls.get("userAgent") : undefined)?.slice(0, 300) ?? null,
          requestId: active ? (this.cls.getId() ?? null) : null,
        },
      });
    } catch (err) {
      this.logger.warn(`Could not write audit log ${entry.action} ${entry.entityType}: ${(err as Error).message}`);
    }
  }
}
