import { Injectable, Logger } from "@nestjs/common";
import type { NotificationType, NotificationView } from "@arya-hms/shared";
import type { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";

export interface OutgoingNotification {
  clinicId: string;
  userIds: string[];
  type: NotificationType;
  /** Parameters for the translated text. Never medical details. */
  params: Record<string, string | number>;
  entityType?: string;
  entityId?: string;
}

/**
 * Where a notification goes. Only the in-app channel exists; SMS / WhatsApp / e-mail channels can implement this
 * interface later without touching the code that raises notifications (master prompt C1).
 */
export interface NotificationChannel {
  readonly kind: "in_app" | "sms" | "whatsapp" | "email";
  send(n: OutgoingNotification): Promise<void>;
}

@Injectable()
export class InAppChannel implements NotificationChannel {
  readonly kind = "in_app" as const;
  constructor(private readonly prisma: PrismaService) {}

  async send(n: OutgoingNotification): Promise<void> {
    if (!n.userIds.length) return;
    await this.prisma.base.notification.createMany({
      data: n.userIds.map((userId) => ({
        clinicId: n.clinicId,
        userId,
        channel: "in_app" as const,
        type: n.type,
        params: n.params,
        entityType: n.entityType ?? null,
        entityId: n.entityId ?? null,
      })),
    });
  }
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly channels: NotificationChannel[];

  constructor(
    private readonly prisma: PrismaService,
    inApp: InAppChannel,
  ) {
    this.channels = [inApp];
  }

  /** Active staff of the clinic who hold any of these permissions (through a role or directly). */
  async usersWith(clinicId: string, keys: string[], exceptUserId?: string): Promise<string[]> {
    const users = await this.prisma.auth.user.findMany({
      where: {
        clinicId,
        isActive: true,
        ...(exceptUserId ? { id: { not: exceptUserId } } : {}),
        OR: [
          { roles: { some: { role: { permissions: { some: { permission: { key: { in: keys } } } } } } } },
          { permissions: { some: { permission: { key: { in: keys } } } } },
        ],
      },
      select: { id: true },
    });
    return users.map((u) => u.id);
  }

  /** Never throws into the caller: a failed notification must not undo a booking or a payment. */
  async notify(n: OutgoingNotification): Promise<void> {
    for (const channel of this.channels) {
      try {
        await channel.send(n);
      } catch (err) {
        this.logger.warn(`Notification ${n.type} via ${channel.kind} failed: ${(err as Error).message}`);
      }
    }
  }

  async notifyPermission(clinicId: string, keys: string[], n: Omit<OutgoingNotification, "clinicId" | "userIds">, exceptUserId?: string) {
    try {
      await this.notify({ ...n, clinicId, userIds: await this.usersWith(clinicId, keys, exceptUserId) });
    } catch (err) {
      this.logger.warn(`Notification ${n.type} failed: ${(err as Error).message}`);
    }
  }

  async mine(user: AuthUser): Promise<{ items: NotificationView[]; unread: number }> {
    const [rows, unread] = await Promise.all([
      this.prisma.base.notification.findMany({ where: { userId: user.id, clinicId: user.clinicId }, orderBy: { createdAt: "desc" }, take: 30 }),
      this.prisma.base.notification.count({ where: { userId: user.id, clinicId: user.clinicId, readAt: null } }),
    ]);
    return {
      unread,
      items: rows.map((r) => ({
        id: r.id,
        type: r.type as NotificationType,
        params: r.params as Record<string, string | number>,
        entityType: r.entityType,
        entityId: r.entityId,
        readAt: r.readAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async markRead(user: AuthUser, input: { ids?: string[]; all?: boolean }) {
    const res = await this.prisma.base.notification.updateMany({
      where: { userId: user.id, clinicId: user.clinicId, readAt: null, ...(input.all ? {} : { id: { in: input.ids ?? [] } }) },
      data: { readAt: new Date() },
    });
    return { marked: res.count };
  }
}
