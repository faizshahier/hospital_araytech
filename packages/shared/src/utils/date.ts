/**
 * Date rules (master prompt A2):
 * - every timestamp is stored in UTC;
 * - it is shown in the clinic time zone, Asia/Kabul (UTC+4:30);
 * - dates are shown in Solar Hijri for fa/ps and Gregorian for en.
 */
import type { DigitStyle } from "../enums";
import { LOCALE_INFO, calendarFor, getCalendarPreference, type CalendarKind, type CalendarPref, type Locale } from "../locales";
import { formatDigits, numberingSystem, toLatinDigits } from "./digits";
import { gregorianToJalali, isValidJalaliDate, jalaliMonthLength, jalaliToGregorian } from "./jalali";

export const CLINIC_TIME_ZONE = "Asia/Kabul";

export interface WallTime {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const partsFormatter = new Map<string, Intl.DateTimeFormat>();

/** The wall-clock date and time of an instant in the given time zone (Gregorian). */
export function toZonedWallTime(date: Date, timeZone: string = CLINIC_TIME_ZONE): WallTime {
  let fmt = partsFormatter.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      calendar: "gregory",
      numberingSystem: "latn",
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    partsFormatter.set(timeZone, fmt);
  }
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(fmt.formatToParts(date).find((p) => p.type === type)?.value ?? 0);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

/** Offset of the time zone from UTC at that instant, in minutes (Kabul: +270). */
export function timeZoneOffsetMinutes(date: Date, timeZone: string = CLINIC_TIME_ZONE): number {
  const w = toZonedWallTime(date, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/** The UTC instant for a wall-clock time in the time zone, e.g. 09:00 in Kabul -> 04:30Z. */
export function fromZonedWallTime(
  wall: Pick<WallTime, "year" | "month" | "day"> & Partial<Pick<WallTime, "hour" | "minute" | "second">>,
  timeZone: string = CLINIC_TIME_ZONE,
): Date {
  const guess = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour ?? 0, wall.minute ?? 0, wall.second ?? 0);
  // Two passes handle zones with DST; Kabul has a fixed offset, so the first pass is already exact.
  let result = guess - timeZoneOffsetMinutes(new Date(guess), timeZone) * 60000;
  result = guess - timeZoneOffsetMinutes(new Date(result), timeZone) * 60000;
  return new Date(result);
}

/** Today's date in Kabul as Solar Hijri. */
export function toJalaliInZone(date: Date, timeZone: string = CLINIC_TIME_ZONE) {
  const w = toZonedWallTime(date, timeZone);
  return gregorianToJalali(w.year, w.month, w.day);
}

export interface DateRange {
  /** Inclusive start (UTC instant). */
  start: Date;
  /** Exclusive end (UTC instant). */
  end: Date;
}

/** UTC range covering a whole Solar Hijri month in Kabul time — used for monthly reports in fa/ps. */
export function jalaliMonthRange(jy: number, jm: number, timeZone: string = CLINIC_TIME_ZONE): DateRange {
  const first = jalaliToGregorian(jy, jm, 1);
  const nextY = jm === 12 ? jy + 1 : jy;
  const nextM = jm === 12 ? 1 : jm + 1;
  const next = jalaliToGregorian(nextY, nextM, 1);
  return {
    start: fromZonedWallTime({ year: first.gy, month: first.gm, day: first.gd }, timeZone),
    end: fromZonedWallTime({ year: next.gy, month: next.gm, day: next.gd }, timeZone),
  };
}

/** UTC range covering a Gregorian month in Kabul time — used for monthly reports in en. */
export function gregorianMonthRange(gy: number, gm: number, timeZone: string = CLINIC_TIME_ZONE): DateRange {
  const nextY = gm === 12 ? gy + 1 : gy;
  const nextM = gm === 12 ? 1 : gm + 1;
  return {
    start: fromZonedWallTime({ year: gy, month: gm, day: 1 }, timeZone),
    end: fromZonedWallTime({ year: nextY, month: nextM, day: 1 }, timeZone),
  };
}

/** UTC range covering one calendar day in Kabul. */
export function dayRange(date: Date, timeZone: string = CLINIC_TIME_ZONE): DateRange {
  const w = toZonedWallTime(date, timeZone);
  const start = fromZonedWallTime({ year: w.year, month: w.month, day: w.day }, timeZone);
  const nextDay = new Date(Date.UTC(w.year, w.month - 1, w.day + 1));
  const end = fromZonedWallTime(
    { year: nextDay.getUTCFullYear(), month: nextDay.getUTCMonth() + 1, day: nextDay.getUTCDate() },
    timeZone,
  );
  return { start, end };
}

export interface FormatDateOptions {
  digits?: DigitStyle;
  withTime?: boolean;
  /** "long" writes the month name; "short" is numeric (1403/01/15). */
  style?: "short" | "long";
  timeZone?: string;
  /** Calendar preference (clinic setting). Defaults to the active preference — see `setCalendarPreference`. */
  calendar?: CalendarPref;
}

/**
 * Afghan Solar Hijri month names (Hamal … Hut). Built in rather than taken from the browser: browsers ship
 * no Pashto names for this calendar (Chrome writes "Azar 13, 1405 AP"), and Node's data adds an "AP" era.
 */
export const SOLAR_MONTHS: Record<Locale, readonly string[]> = {
  fa: ["حمل", "ثور", "جوزا", "سرطان", "اسد", "سنبله", "میزان", "عقرب", "قوس", "جدی", "دلو", "حوت"],
  ps: ["وری", "غویی", "غبرګولی", "چنګاښ", "زمری", "وږی", "تله", "لړم", "لیندۍ", "مرغومی", "سلواغه", "کب"],
  en: ["Hamal", "Sawr", "Jawza", "Saratan", "Asad", "Sunbula", "Mizan", "Aqrab", "Qaws", "Jadi", "Dalw", "Hut"],
};

/** Gregorian month names as written in Afghanistan, for Dari/Pashto screens set to the Gregorian calendar. */
export const GREGORIAN_MONTHS: Record<Locale, readonly string[]> = {
  fa: ["جنوری", "فبروری", "مارچ", "اپریل", "می", "جون", "جولای", "اگست", "سپتمبر", "اکتوبر", "نومبر", "دسمبر"],
  ps: ["جنوري", "فبروري", "مارچ", "اپریل", "می", "جون", "جولای", "اګست", "سپتمبر", "اکتوبر", "نومبر", "دسمبر"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};

/** Month names for a language in a calendar. */
export function monthNames(locale: Locale, kind: CalendarKind): readonly string[] {
  return kind === "persian" ? SOLAR_MONTHS[locale] : GREGORIAN_MONTHS[locale];
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * Format an instant for display, always in Kabul time. The calendar follows the clinic setting: by default
 * Solar Hijri in fa/ps and Gregorian in en; "solar_hijri" or "gregorian" use one calendar in every language.
 */
export function formatDate(date: Date, locale: Locale, opts: FormatDateOptions = {}): string {
  const digits = opts.digits ?? (locale === "en" ? "latin" : "persian");
  const timeZone = opts.timeZone ?? CLINIC_TIME_ZONE;
  const kind = calendarFor(locale, opts.calendar ?? getCalendarPreference());
  if (kind !== LOCALE_INFO[locale].calendar) {
    // Calendar chosen against the language's usual one: "13 Qaws 1405" in English, "13 دسمبر 2026" in Dari.
    const w = toZonedWallTime(date, timeZone);
    const c = kind === "persian" ? (({ jy, jm, jd }) => ({ y: jy, m: jm, d: jd }))(gregorianToJalali(w.year, w.month, w.day)) : { y: w.year, m: w.month, d: w.day };
    const day = opts.style === "long" ? `${c.d} ${monthNames(locale, kind)[c.m - 1]} ${c.y}` : `${c.y}/${pad2(c.m)}/${pad2(c.d)}`;
    const text = opts.withTime ? `${day}${locale === "en" ? "," : "،"} ${pad2(w.hour)}:${pad2(w.minute)}` : day;
    return formatDigits(text, digits);
  }
  if (locale === "en") {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone,
      calendar: "gregory",
      numberingSystem: numberingSystem(digits),
      year: "numeric",
      month: opts.style === "long" ? "long" : "2-digit",
      day: "2-digit",
      ...(opts.withTime ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : {}),
    }).format(date);
  }
  // Dari and Pashto: "13 قوس 1405" / "13 لیندۍ 1405" (long) or "1405/09/13" (short), digits as preferred.
  const w = toZonedWallTime(date, timeZone);
  const j = gregorianToJalali(w.year, w.month, w.day);
  const day = opts.style === "long" ? `${j.jd} ${SOLAR_MONTHS[locale][j.jm - 1]} ${j.jy}` : `${j.jy}/${pad2(j.jm)}/${pad2(j.jd)}`;
  const text = opts.withTime ? `${day}، ${pad2(w.hour)}:${pad2(w.minute)}` : day;
  return formatDigits(text, digits);
}

/** "قوس 1405" / "لیندۍ 1405" / "December 2026": the month an instant falls in, in Kabul. */
export function formatMonthYear(
  date: Date,
  locale: Locale,
  digits: DigitStyle = locale === "en" ? "latin" : "persian",
  timeZone: string = CLINIC_TIME_ZONE,
  calendar: CalendarPref = getCalendarPreference(),
): string {
  const kind = calendarFor(locale, calendar);
  if (kind !== LOCALE_INFO[locale].calendar) {
    const w = toZonedWallTime(date, timeZone);
    const c = kind === "persian" ? toJalaliInZone(date, timeZone) : { jy: w.year, jm: w.month };
    return formatDigits(`${monthNames(locale, kind)[c.jm - 1]} ${c.jy}`, digits);
  }
  if (locale === "en") {
    return new Intl.DateTimeFormat("en-GB", { timeZone, calendar: "gregory", numberingSystem: numberingSystem(digits), month: "long", year: "numeric" }).format(date);
  }
  const j = toJalaliInZone(date, timeZone);
  return formatDigits(`${SOLAR_MONTHS[locale][j.jm - 1]} ${j.jy}`, digits);
}

/**
 * Parse a date typed in the given calendar ("1403/01/15", "۱۴۰۳-۰۱-۱۵", "2024-04-03")
 * into the UTC instant of midnight that day in Kabul. Returns null if invalid.
 */
export function parseCalendarDate(
  input: string,
  calendar: "persian" | "gregory",
  timeZone: string = CLINIC_TIME_ZONE,
): Date | null {
  const m = toLatinDigits(input.trim()).match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (calendar === "persian") {
    if (!isValidJalaliDate(y, mo, d)) return null;
    const g = jalaliToGregorian(y, mo, d);
    return fromZonedWallTime({ year: g.gy, month: g.gm, day: g.gd }, timeZone);
  }
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
  return fromZonedWallTime({ year: y, month: mo, day: d }, timeZone);
}

export { jalaliMonthLength };
