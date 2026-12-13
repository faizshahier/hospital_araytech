import { Injectable, SetMetadata, type CallHandler, type ExecutionContext, type NestInterceptor } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { PATH_METADATA } from "@nestjs/common/constants";
import type { Request } from "express";
import { concatMap, type Observable } from "rxjs";
import type { AuthUser } from "../auth/auth.types";
import { AuditService } from "./audit.service";

export const SKIP_AUDIT = "skipAudit";
/** For controllers that write their own, more detailed audit entries (medical, billing) or none (auth, reads). */
export const SkipAudit = () => SetMetadata(SKIP_AUDIT, true);

/** Field names that are never written to the audit log, even as names. */
const SECRET = /password|token|secret|national/i;

/**
 * Writes an audit_logs row for every successful create / update / delete by a signed-in user (master prompt C1).
 * It records which fields were sent — never their values — so no personal or clinical text lands in the log.
 * Viewing a medical record is audited by the medical service itself.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== "http") return next.handle();
    const req = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const method = req.method.toUpperCase();
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(method)) return next.handle();
    if (this.reflector.getAllAndOverride<boolean>(SKIP_AUDIT, [context.getHandler(), context.getClass()])) return next.handle();

    const base = String(this.reflector.get<string>(PATH_METADATA, context.getClass()) ?? "").replace(/^\/|\/$/g, "");
    const sub = String(this.reflector.get<string>(PATH_METADATA, context.getHandler()) ?? "").replace(/^\/|\/$/g, "");
    const route = [base, sub].filter(Boolean).join("/");
    const params = (req.params ?? {}) as Record<string, string>;
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? (req.body as Record<string, unknown>) : {};

    // The response waits for the audit row, so a change is never reported as done without its trail.
    return next.handle().pipe(
      concatMap(async (result) => {
        const user = req.user;
        if (!user) return result;
        const resultId = result && typeof result === "object" && "id" in result ? String((result as { id: unknown }).id) : null;
        const action = method === "DELETE" ? "delete" : method === "POST" && !params.id ? "create" : "update";
        const entityType = (route.split("/").find((s) => s && !s.startsWith(":")) ?? "unknown").replace(/-/g, "_");
        await this.audit.record({
          clinicId: user.clinicId,
          actorId: user.id,
          action,
          entityType,
          entityId: params.id ?? resultId,
          after: { route: `${method} /${route}`, fields: Object.keys(body).filter((k) => !SECRET.test(k)) },
        });
        return result;
      }),
    );
  }
}
