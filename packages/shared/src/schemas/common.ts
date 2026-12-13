import { z } from "zod";
import { LOCALES } from "../locales";
import { normalizePhone } from "../utils/phone";
import { toLatinDigits } from "../utils/digits";

export const uuidSchema = z.uuid();
export const localeSchema = z.enum(LOCALES);

/** Accepts Persian/Latin digits and any common format; outputs E.164 (+93…). */
export const phoneSchema = z
  .string()
  .trim()
  .min(1, "validation.required")
  .transform((value, ctx) => {
    const e164 = normalizePhone(value);
    if (!e164) {
      ctx.addIssue({ code: "custom", message: "validation.phone_invalid" });
      return z.NEVER;
    }
    return e164;
  });

/** Integers in query strings may arrive with Persian digits. */
const intFromQuery = (def: number, min: number, max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? Number(toLatinDigits(v)) : v),
    z.number().int().min(min).max(max).default(def),
  );

export const paginationQuerySchema = z.object({
  page: intFromQuery(1, 1, 100_000),
  pageSize: intFromQuery(20, 1, 100),
  sort: z
    .string()
    .regex(/^-?[a-zA-Z_]+$/, "validation.sort_invalid")
    .optional(),
  q: z.string().trim().max(100).optional(),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** Standard API envelope (master prompt C3). */
export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PageMeta | Record<string, unknown>;
}

export interface ApiFailure {
  success: false;
  error: {
    /** Stable machine code, e.g. "AUTH_INVALID_CREDENTIALS". */
    code: string;
    /** Translation key, e.g. "errors.auth.invalid_credentials" — never an English sentence. */
    message: string;
    details?: unknown;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;
