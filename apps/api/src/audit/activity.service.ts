import { Injectable, Logger } from "@nestjs/common";
import type { Prisma } from "@arya-hms/db";
import { PrismaService } from "../prisma/prisma.service";

export interface ActivityEntry {
  clinicId: string;
  actorId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  metadata?: Prisma.InputJsonValue;
  ip?: string;
  userAgent?: string;
}

/** Writes user actions (login, logout, export, print…) to activity_logs. Never throws into the caller. */
@Injectable()
export class ActivityService {
  private readonly logger = new Logger(ActivityService.name);

  constructor(private readonly prisma: PrismaService) {}

  async log(entry: ActivityEntry): Promise<void> {
    try {
      await this.prisma.base.activityLog.create({
        data: {
          clinicId: entry.clinicId,
          actorId: entry.actorId ?? null,
          action: entry.action,
          entityType: entry.entityType ?? null,
          entityId: entry.entityId ?? null,
          metadata: entry.metadata ?? {},
          ip: entry.ip ?? null,
          userAgent: entry.userAgent?.slice(0, 300) ?? null,
        },
      });
    } catch (err) {
      this.logger.warn(`Could not write activity log "${entry.action}": ${(err as Error).message}`);
    }
  }
}
