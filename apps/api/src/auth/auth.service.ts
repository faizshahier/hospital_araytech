import { HttpStatus, Injectable } from "@nestjs/common";
import type { ChangePasswordInput, LoginInput, UpdatePreferencesInput } from "@arya-hms/shared";
import { env } from "../config/env";
import { AppError } from "../common/app-error";
import { ActivityService } from "../audit/activity.service";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthUser, RequestMeta } from "./auth.types";
import { isLocked, registerLoginFailure } from "./lockout";
import { PasswordService } from "./password.service";
import { SessionService, type IssuedTokens } from "./session.service";

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly activity: ActivityService,
  ) {}

  private async recordAttempt(email: string, userId: string | null, success: boolean, reason: string, meta: RequestMeta) {
    await this.prisma.base.loginAttempt.create({
      data: { email, userId, success, reason, ip: meta.ip ?? null, userAgent: meta.userAgent?.slice(0, 300) ?? null },
    });
  }

  async login(input: LoginInput, meta: RequestMeta): Promise<IssuedTokens> {
    const now = new Date();
    const user = await this.prisma.auth.user.findFirst({ where: { email: input.email } });

    if (!user) {
      await this.passwords.verify(null, input.password); // constant-ish timing
      await this.recordAttempt(input.email, null, false, "unknown_email", meta);
      throw AppError.unauthenticated("INVALID_CREDENTIALS");
    }

    if (isLocked(user.lockedUntil, now)) {
      await this.recordAttempt(input.email, user.id, false, "locked", meta);
      throw new AppError("ACCOUNT_LOCKED", HttpStatus.LOCKED, { lockedUntil: user.lockedUntil });
    }

    const valid = await this.passwords.verify(user.passwordHash, input.password);
    if (!valid) {
      const next = registerLoginFailure(user.failedLoginCount, now, env.LOGIN_MAX_FAILURES, env.LOGIN_LOCK_MINUTES);
      await this.prisma.base.user.update({ where: { id: user.id }, data: next });
      await this.recordAttempt(input.email, user.id, false, next.lockedUntil ? "wrong_password_locked" : "wrong_password", meta);
      if (next.lockedUntil) {
        await this.activity.log({ clinicId: user.clinicId, actorId: user.id, action: "auth.account_locked", ip: meta.ip, userAgent: meta.userAgent });
        throw new AppError("ACCOUNT_LOCKED", HttpStatus.LOCKED, { lockedUntil: next.lockedUntil });
      }
      throw AppError.unauthenticated("INVALID_CREDENTIALS");
    }

    if (!user.isActive) {
      await this.recordAttempt(input.email, user.id, false, "disabled", meta);
      throw new AppError("ACCOUNT_DISABLED", HttpStatus.FORBIDDEN);
    }

    await this.prisma.base.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now },
    });
    await this.recordAttempt(input.email, user.id, true, "ok", meta);
    const tokens = await this.sessions.start(user, meta);
    await this.activity.log({ clinicId: user.clinicId, actorId: user.id, action: "auth.login", ip: meta.ip, userAgent: meta.userAgent });
    return tokens;
  }

  refresh(rawToken: string | undefined, meta: RequestMeta): Promise<IssuedTokens> {
    return this.sessions.rotate(rawToken, meta);
  }

  async logout(rawToken: string | undefined, meta: RequestMeta): Promise<void> {
    const ended = await this.sessions.endByRefreshToken(rawToken);
    if (ended) {
      await this.activity.log({ clinicId: ended.clinicId, actorId: ended.userId, action: "auth.logout", ip: meta.ip, userAgent: meta.userAgent });
    }
  }

  /** Change own password: ends every session, then starts a fresh one for this browser. */
  async changePassword(user: AuthUser, input: ChangePasswordInput, meta: RequestMeta): Promise<IssuedTokens> {
    const record = await this.prisma.auth.user.findFirst({ where: { id: user.id }, select: { passwordHash: true } });
    if (!record || !(await this.passwords.verify(record.passwordHash, input.currentPassword))) {
      throw new AppError("WRONG_PASSWORD", HttpStatus.BAD_REQUEST);
    }
    await this.prisma.base.user.update({
      where: { id: user.id },
      data: { passwordHash: await this.passwords.hash(input.newPassword), passwordChangedAt: new Date(), updatedById: user.id },
    });
    await this.sessions.revokeAllForUser(user.id, "password_changed");
    await this.activity.log({ clinicId: user.clinicId, actorId: user.id, action: "auth.password_changed", ip: meta.ip, userAgent: meta.userAgent });
    return this.sessions.start(user, meta);
  }

  async updatePreferences(user: AuthUser, input: UpdatePreferencesInput): Promise<void> {
    await this.prisma.db.user.update({ where: { id: user.id }, data: { ...input, updatedById: user.id } });
  }
}
