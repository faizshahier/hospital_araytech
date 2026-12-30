import { Controller, Get, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import { PERMISSIONS, auditQuerySchema, fromZonedWallTime, type AuditRow } from "@arya-hms/shared";
import type { Prisma } from "@arya-hms/db";
import { CurrentUser, RequirePermissions } from "../common/decorators";
import { Page } from "../common/page";
import type { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";

class AuditQueryDto extends createZodDto(auditQuerySchema) {}

const day = (iso: string, plus = 0) => {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return fromZonedWallTime({ year: y, month: m, day: d + plus });
};

type Row = { id: string; createdAt: Date; actorId: string | null; action: string; entityType: string | null; entityId: string | null; details: unknown; ip: string | null };

@ApiTags("audit")
@Controller("audit")
export class AuditLogController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.AUDIT_READ)
  @ApiOperation({ summary: "Audit trail (who changed or viewed which record) or activity log (sign-ins, prints, exports)." })
  async list(@Query() q: AuditQueryDto, @CurrentUser() user: AuthUser): Promise<Page<AuditRow>> {
    const createdAt = q.from || q.to ? { ...(q.from ? { gte: day(q.from) } : {}), ...(q.to ? { lt: day(q.to, 1) } : {}) } : undefined;
    const common = {
      clinicId: user.clinicId,
      ...(q.actorId ? { actorId: q.actorId } : {}),
      ...(q.entityType ? { entityType: q.entityType } : {}),
      ...(createdAt ? { createdAt } : {}),
    };
    const skip = (q.page - 1) * q.pageSize;
    let rows: Row[];
    let total: number;
    if (q.source === "audit") {
      const actions = ["create", "update", "delete", "view"];
      const where: Prisma.AuditLogWhereInput = { ...common, ...(q.action && actions.includes(q.action) ? { action: q.action as "create" } : {}) };
      const [r, t] = await Promise.all([
        this.prisma.base.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take: q.pageSize }),
        this.prisma.base.auditLog.count({ where }),
      ]);
      rows = r.map((x) => ({ ...x, action: x.action as string, details: { before: x.before, after: x.after } }));
      total = t;
    } else {
      const where: Prisma.ActivityLogWhereInput = { ...common, ...(q.action ? { action: { startsWith: q.action } } : {}) };
      const [r, t] = await Promise.all([
        this.prisma.base.activityLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take: q.pageSize }),
        this.prisma.base.activityLog.count({ where }),
      ]);
      rows = r.map((x) => ({ ...x, details: x.metadata }));
      total = t;
    }
    const ids = [...new Set(rows.map((r) => r.actorId).filter((x): x is string => !!x))];
    const names = new Map(
      (await this.prisma.base.user.findMany({ where: { id: { in: ids }, clinicId: user.clinicId }, select: { id: true, fullName: true } })).map((u) => [u.id, u.fullName]),
    );
    return Page.of(
      rows.map((r) => ({
        id: r.id,
        at: r.createdAt.toISOString(),
        actor: r.actorId ? (names.get(r.actorId) ?? null) : null,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        details: r.details,
        ip: r.ip,
      })),
      total,
      q,
    );
  }
}
