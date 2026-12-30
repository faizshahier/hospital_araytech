import { HttpStatus } from "@nestjs/common";
import { ERROR_CODES, type ErrorCode } from "@arya-hms/shared";

/** Domain error with a stable code; the filter turns it into { success: false, error: { code, message, details } }. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly status: HttpStatus,
    readonly details?: unknown,
  ) {
    super(ERROR_CODES[code]);
    this.name = "AppError";
  }

  /** Translation key sent to the client. */
  get messageKey(): string {
    return ERROR_CODES[this.code];
  }

  static unauthenticated(code: ErrorCode = "UNAUTHENTICATED") {
    return new AppError(code, HttpStatus.UNAUTHORIZED);
  }
  static forbidden(details?: unknown) {
    return new AppError("FORBIDDEN", HttpStatus.FORBIDDEN, details);
  }
  static notFound(details?: unknown) {
    return new AppError("NOT_FOUND", HttpStatus.NOT_FOUND, details);
  }
  static conflict(details?: unknown) {
    return new AppError("CONFLICT", HttpStatus.CONFLICT, details);
  }
  static validation(details?: unknown) {
    return new AppError("VALIDATION_FAILED", HttpStatus.BAD_REQUEST, details);
  }
}
