import { Injectable, StreamableFile, type CallHandler, type ExecutionContext, type NestInterceptor } from "@nestjs/common";
import { map, type Observable } from "rxjs";
import type { ApiSuccess } from "@arya-hms/shared";
import { Page } from "./page";

/** Wraps every successful response in the standard envelope { success: true, data, meta? }. */
@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<ApiSuccess<unknown> | StreamableFile> {
    return next.handle().pipe(
      map((result: unknown) => {
        // Files (PDF downloads) are sent as they are.
        if (result instanceof StreamableFile) return result;
        if (result instanceof Page) return { success: true as const, data: result.items, meta: result.meta };
        return { success: true as const, data: result ?? null };
      }),
    );
  }
}
