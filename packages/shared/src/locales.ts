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

// ───────────── Enabled interface languages (deployment setting) ─────────────

/**
 * Languages offered in this installation. Read from a comma-separated list such as "fa,en"
 * (NEXT_PUBLIC_ENABLED_LOCALES on the web app). The default language is always included; unknown codes are ignored.
 * The other languages stay in the code and can be switched back on without a rebuild of the API.
 */
export const DEFAULT_ENABLED_LOCALES = "fa,en";

export function parseEnabledLocales(raw: string | null | undefined = DEFAULT_ENABLED_LOCALES): Locale[] {
  const wanted = new Set((raw || DEFAULT_ENABLED_LOCALES).split(",").map((s) => s.trim().toLowerCase()));
  wanted.add(DEFAULT_LOCALE);
  return LOCALES.filter((l) => wanted.has(l));
}

// ───────────── Calendar used to show dates (clinic setting) ─────────────

/**
 * by_language: Solar Hijri in Dari/Pashto, Gregorian in English (the original behaviour).
 * solar_hijri / gregorian: the same calendar in every language — the head of the hospital chooses.
 */
export const CALENDAR_PREFS = ["by_language", "solar_hijri", "gregorian"] as const;
export type CalendarPref = (typeof CALENDAR_PREFS)[number];
export type CalendarKind = "persian" | "gregory";

let activeCalendarPref: CalendarPref = "by_language";

/** Set once per app from the signed-in user's clinic settings (web), so helpers that only know the locale follow it. */
export function setCalendarPreference(pref: CalendarPref | null | undefined): void {
  activeCalendarPref = pref && (CALENDAR_PREFS as readonly string[]).includes(pref) ? pref : "by_language";
}

export function getCalendarPreference(): CalendarPref {
  return activeCalendarPref;
}

/** The calendar to use for a language under a preference (defaults to the active preference). */
export function calendarFor(locale: Locale, pref: CalendarPref = activeCalendarPref): CalendarKind {
  if (pref === "solar_hijri") return "persian";
  if (pref === "gregorian") return "gregory";
  return LOCALE_INFO[locale].calendar;
}
