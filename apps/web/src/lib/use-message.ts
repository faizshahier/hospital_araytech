"use client";

import { useTranslations } from "next-intl";
import { ApiError } from "./api/client";

/**
 * Translate a key that arrives at runtime (API error messages, Zod validation messages).
 * Unknown keys fall back to a generic message instead of showing the raw key.
 */
export function useRuntimeMessage() {
  const t = useTranslations();
  return (keyOrError: unknown, fallback = "errors.internal"): string => {
    const key =
      keyOrError instanceof ApiError ? keyOrError.messageKey : typeof keyOrError === "string" ? keyOrError : fallback;
    const k = key as Parameters<typeof t>[0];
    return t.has(k) ? t(k) : t(fallback as Parameters<typeof t>[0]);
  };
}
