import type { ClsStore } from "nestjs-cls";
import type { Locale } from "@dockter/shared";

/** Per-request context (AsyncLocalStorage via nestjs-cls). */
export interface AppClsStore extends ClsStore {
  clinicId?: string;
  userId?: string;
  locale: Locale;
  ip?: string;
  userAgent?: string;
}
