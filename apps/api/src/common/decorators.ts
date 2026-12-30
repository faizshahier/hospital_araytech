import { SetMetadata, applyDecorators, createParamDecorator, type ExecutionContext } from "@nestjs/common";
import { ApiExtension } from "@nestjs/swagger";
import type { PermissionKey } from "@arya-hms/shared";
import type { AuthUser } from "../auth/auth.types";

export const IS_PUBLIC = "isPublic";
export const REQUIRED_PERMISSIONS = "requiredPermissions";
export const ANY_PERMISSIONS = "anyPermissions";

/** Route does not need a signed-in user. */
export const Public = () => applyDecorators(SetMetadata(IS_PUBLIC, true), ApiExtension("x-public", true));

/** The user must hold every listed permission. */
export const RequirePermissions = (...keys: PermissionKey[]) =>
  applyDecorators(SetMetadata(REQUIRED_PERMISSIONS, keys), ApiExtension("x-permissions", { all: keys }));

/** The user must hold at least one of the listed permissions (e.g. appointments.read OR appointments.read_own). */
export const RequireAnyPermission = (...keys: PermissionKey[]) =>
  applyDecorators(SetMetadata(ANY_PERMISSIONS, keys), ApiExtension("x-permissions", { any: keys }));

/** The signed-in user (set by JwtAuthGuard). */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest<{ user: AuthUser }>().user;
});
