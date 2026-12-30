import { Injectable, type CanActivate, type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { ClsService } from "nestjs-cls";
import { hasAllPermissions, hasAnyPermission } from "@arya-hms/shared";
import { AppError } from "../common/app-error";
import { ANY_PERMISSIONS, IS_PUBLIC, REQUIRED_PERMISSIONS } from "../common/decorators";
import type { AppClsStore } from "../context/cls";
import { AuthContextService } from "./auth-context.service";
import type { AuthUser } from "./auth.types";
import { ACCESS_COOKIE } from "./cookies";
import { SessionService } from "./session.service";

function readAccessToken(req: Request): string | undefined {
  const fromCookie = (req.cookies as Record<string, string> | undefined)?.[ACCESS_COOKIE];
  if (fromCookie) return fromCookie;
  // Bearer tokens are accepted for API tools (Swagger "Authorize", scripts).
  const header = req.headers.authorization;
  return header?.startsWith("Bearer ") ? header.slice(7) : undefined;
}

/** Global guard: every route needs a valid session unless marked @Public(). Sets the clinic in request context. */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly authContext: AuthContextService,
    private readonly cls: ClsService<AppClsStore>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const token = readAccessToken(req);
    if (!token) throw AppError.unauthenticated();
    const payload = await this.sessions.verifyAccessToken(token);
    if (!payload) throw AppError.unauthenticated("SESSION_EXPIRED");
    const user = await this.authContext.load(payload.sub, payload.sid);
    if (!user) throw AppError.unauthenticated("SESSION_EXPIRED");

    req.user = user;
    this.cls.set("userId", user.id);
    this.cls.set("clinicId", user.clinicId);
    return true;
  }
}

/** Global guard: enforces @RequirePermissions / @RequireAnyPermission. The UI hides actions, but this decides. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    const all = this.reflector.getAllAndOverride<string[] | undefined>(REQUIRED_PERMISSIONS, targets);
    const any = this.reflector.getAllAndOverride<string[] | undefined>(ANY_PERMISSIONS, targets);
    if (!all?.length && !any?.length) return true;

    const user = context.switchToHttp().getRequest<{ user?: AuthUser }>().user;
    if (!user) throw AppError.unauthenticated();
    if (all?.length && !hasAllPermissions(user.permissions, all)) throw AppError.forbidden({ required: all });
    if (any?.length && !hasAnyPermission(user.permissions, any)) throw AppError.forbidden({ anyOf: any });
    return true;
  }
}
