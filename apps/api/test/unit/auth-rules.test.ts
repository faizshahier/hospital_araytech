import { HttpException, HttpStatus } from "@nestjs/common";
import type { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { describe, expect, it } from "vitest";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS } from "@arya-hms/shared";

import { AppError } from "../../src/common/app-error";
import { ANY_PERMISSIONS, REQUIRED_PERMISSIONS } from "../../src/common/decorators";
import { toFailure } from "../../src/common/http-exception.filter";
import { PermissionsGuard } from "../../src/auth/guards";
import { isLocked, registerLoginFailure } from "../../src/auth/lockout";

function contextFor(permissions: readonly string[], meta: Record<string, string[]>): ExecutionContext {
  const handler = () => undefined;
  for (const [key, value] of Object.entries(meta)) Reflect.defineMetadata(key, value, handler);
  return {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => ({ user: { permissions: new Set(permissions) } }) }),
  } as unknown as ExecutionContext;
}

describe("PermissionsGuard", () => {
  const guard = new PermissionsGuard(new Reflector());

  it("allows routes without permission metadata", () => {
    expect(guard.canActivate(contextFor([], {}))).toBe(true);
  });

  it("requires every listed permission", () => {
    const ctx = contextFor(DEFAULT_ROLE_PERMISSIONS.receptionist, { [REQUIRED_PERMISSIONS]: [PERMISSIONS.USERS_MANAGE] });
    expect(() => guard.canActivate(ctx)).toThrow(AppError);
    const admin = contextFor(DEFAULT_ROLE_PERMISSIONS.super_admin, { [REQUIRED_PERMISSIONS]: [PERMISSIONS.USERS_MANAGE] });
    expect(guard.canActivate(admin)).toBe(true);
  });

  it("supports any-of (own appointments for doctors)", () => {
    const meta = { [ANY_PERMISSIONS]: [PERMISSIONS.APPOINTMENTS_READ, PERMISSIONS.APPOINTMENTS_READ_OWN] };
    expect(guard.canActivate(contextFor(DEFAULT_ROLE_PERMISSIONS.doctor, meta))).toBe(true);
    expect(() => guard.canActivate(contextFor([PERMISSIONS.CMS_EDIT], meta))).toThrow(AppError);
  });

  it("keeps medical records away from reception and accounting", () => {
    const meta = { [REQUIRED_PERMISSIONS]: [PERMISSIONS.MEDICAL_READ] };
    expect(() => guard.canActivate(contextFor(DEFAULT_ROLE_PERMISSIONS.receptionist, meta))).toThrow(AppError);
    expect(() => guard.canActivate(contextFor(DEFAULT_ROLE_PERMISSIONS.accountant, meta))).toThrow(AppError);
    expect(guard.canActivate(contextFor(DEFAULT_ROLE_PERMISSIONS.doctor, meta))).toBe(true);
  });
});

describe("account lockout", () => {
  const now = new Date("2026-11-21T08:00:00Z");
  it("locks after the fifth failure for 15 minutes", () => {
    let state = { failedLoginCount: 0, lockedUntil: null as Date | null };
    for (let i = 0; i < 4; i += 1) state = registerLoginFailure(state.failedLoginCount, now, 5, 15);
    expect(state).toEqual({ failedLoginCount: 4, lockedUntil: null });
    state = registerLoginFailure(state.failedLoginCount, now, 5, 15);
    expect(state.lockedUntil?.toISOString()).toBe("2026-11-21T08:15:00.000Z");
    expect(isLocked(state.lockedUntil, now)).toBe(true);
    expect(isLocked(state.lockedUntil, new Date("2026-11-21T08:15:01Z"))).toBe(false);
  });
});

describe("error envelope", () => {
  it("maps domain errors to translation keys", () => {
    const { status, body } = toFailure(AppError.unauthenticated("INVALID_CREDENTIALS"));
    expect(status).toBe(401);
    expect(body).toEqual({ success: false, error: { code: "INVALID_CREDENTIALS", message: "errors.auth.invalid_credentials" } });
  });
  it("hides internal errors", () => {
    const { status, body } = toFailure(new Error("database password is hunter2"));
    expect(status).toBe(500);
    expect(JSON.stringify(body)).not.toContain("hunter2");
    expect(body.error.message).toBe("errors.internal");
  });
  it("maps generic HTTP errors by status", () => {
    expect(toFailure(new HttpException("x", HttpStatus.NOT_FOUND)).body.error.code).toBe("NOT_FOUND");
  });
});
