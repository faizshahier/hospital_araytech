import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { HttpStatus, Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { env } from "../config/env";
import { AppError } from "../common/app-error";
import { ActivityService } from "../audit/activity.service";
import { PrismaService } from "../prisma/prisma.service";
import type { AccessTokenPayload, RequestMeta } from "./auth.types";

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
}

/**
 * Access tokens: short-lived JWTs (15 min). Refresh tokens: random, opaque, stored only as an HMAC hash,
 * rotated on every use. All tokens of one login share a family id; presenting an already-rotated token
 * (a sign of theft) revokes the whole family.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly activity: ActivityService,
  ) {}

  hashRefreshToken(token: string): string {
    return createHmac("sha256", env.JWT_REFRESH_SECRET).update(token).digest("hex");
  }

  private newRefreshToken() {
    const token = randomBytes(32).toString("base64url");
    return { token, hash: this.hashRefreshToken(token) };
  }

  private refreshExpiry(now = new Date()) {
    return new Date(now.getTime() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
  }

  signAccessToken(payload: AccessTokenPayload): Promise<string> {
    return this.jwt.signAsync(payload, { secret: env.JWT_ACCESS_SECRET, expiresIn: env.ACCESS_TOKEN_TTL_SECONDS });
  }

  async verifyAccessToken(token: string): Promise<AccessTokenPayload | null> {
    try {
      return await this.jwt.verifyAsync<AccessTokenPayload>(token, { secret: env.JWT_ACCESS_SECRET });
    } catch {
      return null;
    }
  }

  /** Start a new session (login). */
  async start(user: { id: string; clinicId: string }, meta: RequestMeta): Promise<IssuedTokens> {
    const familyId = randomUUID();
    const { token, hash } = this.newRefreshToken();
    await this.prisma.base.refreshToken.create({
      data: {
        userId: user.id,
        familyId,
        tokenHash: hash,
        expiresAt: this.refreshExpiry(),
        ip: meta.ip ?? null,
        userAgent: meta.userAgent?.slice(0, 300) ?? null,
      },
    });
    const accessToken = await this.signAccessToken({ sub: user.id, cid: user.clinicId, sid: familyId });
    return { accessToken, refreshToken: token, sessionId: familyId };
  }

  /** Exchange a refresh token for a new pair. Reuse of a rotated token revokes the whole family. */
  async rotate(rawToken: string | undefined, meta: RequestMeta): Promise<IssuedTokens> {
    if (!rawToken) throw AppError.unauthenticated("SESSION_EXPIRED");
    const now = new Date();
    const existing = await this.prisma.base.refreshToken.findUnique({
      where: { tokenHash: this.hashRefreshToken(rawToken) },
      include: { user: { select: { id: true, clinicId: true, isActive: true, deletedAt: true } } },
    });
    if (!existing) throw AppError.unauthenticated("SESSION_EXPIRED");

    if (existing.revokedAt) {
      await this.revokeFamily(existing.familyId, "reuse_detected");
      await this.activity.log({
        clinicId: existing.user.clinicId,
        actorId: existing.userId,
        action: "auth.refresh_reuse_detected",
        metadata: { familyId: existing.familyId },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      throw new AppError("REFRESH_REUSED", HttpStatus.UNAUTHORIZED);
    }
    if (existing.expiresAt <= now || !existing.user.isActive || existing.user.deletedAt) {
      await this.revokeFamily(existing.familyId, "expired");
      throw AppError.unauthenticated("SESSION_EXPIRED");
    }

    const { token, hash } = this.newRefreshToken();
    const rotated = await this.prisma.base.$transaction(async (tx) => {
      // Conditional update: if another request rotated this token a moment ago, count is 0.
      const created = await tx.refreshToken.create({
        data: {
          userId: existing.userId,
          familyId: existing.familyId,
          tokenHash: hash,
          expiresAt: this.refreshExpiry(now),
          ip: meta.ip ?? null,
          userAgent: meta.userAgent?.slice(0, 300) ?? null,
        },
      });
      const res = await tx.refreshToken.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: { revokedAt: now, revokedReason: "rotated", replacedById: created.id },
      });
      if (res.count === 0) throw new AppError("REFRESH_REUSED", HttpStatus.UNAUTHORIZED);
      return created;
    });

    const accessToken = await this.signAccessToken({
      sub: existing.userId,
      cid: existing.user.clinicId,
      sid: rotated.familyId,
    });
    return { accessToken, refreshToken: token, sessionId: rotated.familyId };
  }

  async revokeFamily(familyId: string, reason: string): Promise<void> {
    await this.prisma.base.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  /** End every session of a user (password change/reset, deactivation). */
  async revokeAllForUser(userId: string, reason: string): Promise<void> {
    await this.prisma.base.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  /** Logout: end the session the refresh token belongs to. Unknown tokens are ignored. */
  async endByRefreshToken(rawToken: string | undefined): Promise<{ userId: string; clinicId: string } | null> {
    if (!rawToken) return null;
    const existing = await this.prisma.base.refreshToken.findUnique({
      where: { tokenHash: this.hashRefreshToken(rawToken) },
      include: { user: { select: { clinicId: true } } },
    });
    if (!existing) return null;
    await this.revokeFamily(existing.familyId, "logout");
    return { userId: existing.userId, clinicId: existing.user.clinicId };
  }
}
