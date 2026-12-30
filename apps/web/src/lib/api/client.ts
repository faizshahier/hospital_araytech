/**
 * Typed API client generated from the API's OpenAPI document (`pnpm api:client`).
 * Calls go to /api/v1/* on the web origin; Next.js proxies them to the NestJS API, so the httpOnly auth
 * cookies are first-party. On a 401 the client refreshes the session once and retries the request.
 */
import createClient from "openapi-fetch";
import type { ApiFailure, ApiSuccess } from "@arya-hms/shared";
import type { paths } from "./schema";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    /** Translation key, e.g. "errors.auth.invalid_credentials". */
    readonly messageKey: string,
    readonly details?: unknown,
  ) {
    super(messageKey);
    this.name = "ApiError";
  }
}

let refreshing: Promise<boolean> | null = null;

/** One refresh at a time, shared by every request that hit a 401 (rotation would otherwise look like reuse). */
export function refreshSession(): Promise<boolean> {
  refreshing ??= fetch("/api/v1/auth/refresh", { method: "POST", credentials: "include" })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      setTimeout(() => (refreshing = null), 0);
    });
  return refreshing;
}

async function fetchWithRefresh(request: Request): Promise<Response> {
  const retry = request.clone();
  const response = await fetch(request);
  const isAuthCall = new URL(request.url).pathname.startsWith("/api/v1/auth/");
  if (response.status !== 401 || isAuthCall) return response;
  return (await refreshSession()) ? fetch(retry) : response;
}

export const api = createClient<paths>({
  baseUrl: typeof window === "undefined" ? (process.env.API_URL ?? "http://localhost:4200") : "",
  credentials: "include",
  fetch: fetchWithRefresh,
});

/** Turn an openapi-fetch result into the `data` payload, or throw an ApiError with a translation key. */
export async function unwrap<T>(
  call: Promise<{ data?: unknown; error?: unknown; response: Response }>,
): Promise<T> {
  let result: Awaited<typeof call>;
  try {
    result = await call;
  } catch {
    throw new ApiError(0, "NETWORK", "errors.network");
  }
  const body = (result.data ?? result.error) as ApiSuccess<T> | ApiFailure | undefined;
  if (result.response.ok && body && body.success) return body.data;
  if (body && !body.success) {
    throw new ApiError(result.response.status, body.error.code, body.error.message, body.error.details);
  }
  throw new ApiError(result.response.status, "INTERNAL", "errors.internal");
}
