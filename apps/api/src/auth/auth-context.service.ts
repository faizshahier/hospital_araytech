import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthUser } from "./auth.types";

/** Loads the signed-in user with roles and effective permissions (role permissions + individually granted ones). */
@Injectable()
export class AuthContextService {
  constructor(private readonly prisma: PrismaService) {}

  async load(userId: string, sessionId: string): Promise<AuthUser | null> {
    const now = new Date();
    const [user, session] = await Promise.all([
      this.prisma.auth.user.findFirst({
        where: { id: userId, isActive: true },
        include: {
          roles: { include: { role: { include: { permissions: { include: { permission: { select: { key: true } } } } } } } },
          permissions: { include: { permission: { select: { key: true } } } },
        },
      }),
      // The session (refresh-token family) must still be alive: logout and password changes end it at once.
      this.prisma.base.refreshToken.findFirst({
        where: { familyId: sessionId, userId, revokedAt: null, expiresAt: { gt: now } },
        select: { id: true },
      }),
    ]);
    if (!user || !session) return null;

    const permissions = new Set<string>();
    for (const ur of user.roles) for (const rp of ur.role.permissions) permissions.add(rp.permission.key);
    for (const up of user.permissions) permissions.add(up.permission.key);

    return {
      id: user.id,
      clinicId: user.clinicId,
      email: user.email,
      fullName: user.fullName,
      locale: user.locale,
      digitStyle: user.digitStyle,
      theme: user.theme,
      sessionId,
      roles: user.roles.map((ur) => ({ id: ur.role.id, key: ur.role.key, name: ur.role.name })),
      permissions,
    };
  }
}
