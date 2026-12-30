/**
 * Display helpers for the clinic screens: dates in Solar Hijri (fa/ps) or Gregorian (en), times in Kabul,
 * digits as the user prefers. Values from the API are UTC ISO strings.
 */
import { LOCALE_INFO, SOLAR_MONTHS, formatDigits, fromZonedWallTime, toZonedWallTime, type DigitStyle, type Locale } from "@arya-hms/shared";
import { isoToCal } from "./calendar";

const MONTHS: Record<Locale, readonly string[]> = {
  ...SOLAR_MONTHS,
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" of an instant in Kabul. */
export function kabulDate(iso: string | Date): string {
  const w = toZonedWallTime(typeof iso === "string" ? new Date(iso) : iso);
  return `${w.year}-${pad(w.month)}-${pad(w.day)}`;
}

/** Minutes after midnight (Kabul) of an instant. */
export function kabulMinute(iso: string | Date): number {
  const w = toZonedWallTime(typeof iso === "string" ? new Date(iso) : iso);
  return w.hour * 60 + w.minute;
}

/** UTC instant of a Kabul date + minute of day. */
export function kabulInstant(date: string, minute: number): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return fromZonedWallTime({ year: y, month: m, day: d, hour: Math.floor(minute / 60), minute: minute % 60 });
}

export function minuteLabel(minute: number, digits: DigitStyle): string {
  return formatDigits(`${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`, digits);
}

/** "3 قوس 1405" / "24 Nov 2026" for a "YYYY-MM-DD" day. */
export function dayLabel(date: string, locale: Locale, digits: DigitStyle): string {
  const c = isoToCal(date, LOCALE_INFO[locale].calendar);
  return formatDigits(`${c.d} ${MONTHS[locale][c.m - 1]} ${c.y}`, digits);
}

export function monthLabel(y: number, m: number, locale: Locale, digits: DigitStyle): string {
  return formatDigits(`${MONTHS[locale][m - 1]} ${y}`, digits);
}

export function timeLabel(iso: string, digits: DigitStyle): string {
  return minuteLabel(kabulMinute(iso), digits);
}

export function dateTimeLabel(iso: string, locale: Locale, digits: DigitStyle): string {
  return `${dayLabel(kabulDate(iso), locale, digits)} · ${timeLabel(iso, digits)}`;
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The clinic week starts on Saturday. */
export function weekStart(date: string): string {
  return addDays(date, -((weekdayOf(date) + 1) % 7));
}

/** Patient name as shown to staff: Dari/Pashto name when the screen is fa/ps and one exists, Latin otherwise (either may be missing). */
export function patientName(p: { nameLatin: string | null; nameLocal?: string | null }, locale: Locale): string {
  return (locale !== "en" ? p.nameLocal || p.nameLatin : p.nameLatin || p.nameLocal) ?? "";
}

/** Doctor name in the screen language (Dari/Pashto name when there is one). */
export function doctorName(d: { nameLatin: string; nameLocal?: Record<string, string | null | undefined> | null }, locale: Locale): string {
  return (locale !== "en" && d.nameLocal?.[locale]?.trim()) || d.nameLatin;
}

/** A text kept per language ({ en, fa, ps }) in the screen language, falling back to Dari, then English. */
export function localText(v: Record<string, string | null | undefined> | null | undefined, locale: Locale): string {
  return (v?.[locale] || v?.fa || v?.en || "").trim();
}

/** Service name in the screen language. */
export function serviceName(s: { name: string; nameLocal?: Record<string, string | null | undefined> | null }, locale: Locale): string {
  return (locale !== "en" && s.nameLocal?.[locale]?.trim()) || s.name;
}

export function digitsFor(user: { digitStyle?: DigitStyle } | undefined, locale: Locale): DigitStyle {
  return user?.digitStyle ?? (locale === "en" ? "latin" : "persian");
}
