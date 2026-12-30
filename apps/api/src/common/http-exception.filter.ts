import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common";
import { ThrottlerException } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { ZodValidationException } from "nestjs-zod";
import { ERROR_CODES, type ApiFailure, type ErrorCode } from "@arya-hms/shared";
import { ClinicScopeError, Prisma } from "@arya-hms/db";
import { AppError } from "./app-error";
import { reportServerError } from "./error-reporter";

interface ZodIssueLike {
  path: PropertyKey[];
  message: string;
  code?: string;
}

const STATUS_CODES: Partial<Record<number, ErrorCode>> = {
  400: "VALIDATION_FAILED",
  401: "UNAUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  429: "RATE_LIMITED",
};

/** Converts every error into { success: false, error: { code, message, details } }. Messages are translation keys. */
export function toFailure(exception: unknown): { status: number; body: ApiFailure } {
  const fail = (status: number, code: ErrorCode, details?: unknown) => ({
    status,
    body: { success: false as const, error: { code, message: ERROR_CODES[code], ...(details !== undefined ? { details } : {}) } },
  });

  if (exception instanceof AppError) return fail(exception.status, exception.code, exception.details);

  if (exception instanceof ZodValidationException) {
    const zodError = exception.getZodError() as { issues?: ZodIssueLike[] };
    const issues = (zodError.issues ?? []).map((i) => ({
      path: i.path.map(String).join("."),
      // Issue messages in packages/shared schemas are translation keys ("validation.phone_invalid").
      message: i.message.startsWith("validation.") ? i.message : `validation.${i.code ?? "invalid"}`,
    }));
    return fail(HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", issues);
  }

  if (exception instanceof ThrottlerException) return fail(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED");

  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    if (exception.code === "P2002") return fail(HttpStatus.CONFLICT, "CONFLICT");
    if (exception.code === "P2025") return fail(HttpStatus.NOT_FOUND, "NOT_FOUND");
  }

  if (exception instanceof ClinicScopeError) return fail(HttpStatus.FORBIDDEN, "FORBIDDEN");

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
      return fail(status, "VALIDATION_FAILED", [{ path: "file", message: "validation.file_too_large" }]);
    }
    return fail(status, STATUS_CODES[status] ?? (status >= 500 ? "INTERNAL" : "VALIDATION_FAILED"));
  }

  return fail(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL");
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger("Exceptions");

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const { status, body } = toFailure(exception);
    if (status >= 500) {
      // Log the error type and message only — never request bodies (they may hold medical data).
      const err = exception instanceof Error ? exception : new Error(String(exception));
      this.logger.error(`${err.name}: ${err.message}`, err.stack);
      const req = host.switchToHttp().getRequest<Request & { id?: string }>();
      // The route pattern (/patients/:id), not the URL, so no ids or query strings leave the server.
      const route = (req.route as { path?: string } | undefined)?.path ?? "unknown";
      reportServerError(err, { method: req.method, route, requestId: req.id ? String(req.id) : null, status });
    }
    res.status(status).json(body);
  }
}
