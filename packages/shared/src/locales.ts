/** Supported interface/content languages. Dari is the default. */
export const LOCALES = ["fa", "ps", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "fa";

export type Direction = "ltr" | "rtl";

export interface LocaleInfo {
  code: Locale;
  /** Value for <html lang>. */
  htmlLang: string;
  dir: Direction;
  /** Name of the language written in that language (for the switcher). */
  nativeName: string;
  /** Calendar used to show dates. */
  calendar: "persian" | "gregory";
}

export const LOCALE_INFO: Record<Locale, LocaleInfo> = {
  fa: { code: "fa", htmlLang: "fa-AF", dir: "rtl", nativeName: "دری", calendar: "persian" },
  ps: { code: "ps", htmlLang: "ps-AF", dir: "rtl", nativeName: "پښتو", calendar: "persian" },
  en: { code: "en", htmlLang: "en", dir: "ltr", nativeName: "English", calendar: "gregory" },
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function localeDir(locale: Locale): Direction {
  return LOCALE_INFO[locale].dir;
}

/**
 * Pick the best supported locale from an Accept-Language header value.
 * "fa-AF,fa;q=0.9,en;q=0.5" -> "fa". Falls back to the default locale.
 */
export function negotiateLocale(
  acceptLanguage: string | null | undefined,
  fallback: Locale = DEFAULT_LOCALE,
): Locale {
  if (!acceptLanguage) return fallback;
  const ranked = acceptLanguage
    .split(",")
    .map((part) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = params.find((p) => p.trim().startsWith("q="));
      return { base: tag.toLowerCase().split("-")[0] ?? "", q: q ? Number(q.split("=")[1]) : 1 };
    })
    .filter((x) => x.base && !Number.isNaN(x.q))
    .sort((a, b) => b.q - a.q);
  for (const { base } of ranked) {
    // "prs" is the ISO 639-3 code for Dari specifically.
    const mapped = base === "prs" ? "fa" : base;
    if (isLocale(mapped)) return mapped;
  }
  return fallback;
}
