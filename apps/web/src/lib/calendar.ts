/**
 * Calendar math for the date picker: Solar Hijri (fa/ps) or Gregorian (en).
 * The value exchanged with the API is always an ISO Gregorian date "YYYY-MM-DD"; "today" is today in Kabul.
 */
import { gregorianToJalali, jalaliMonthLength, jalaliToGregorian, toZonedWallTime } from "@arya-hms/shared";

export type CalendarKind = "persian" | "gregory";

export interface CalDate {
  y: number;
  m: number; // 1-12
  d: number;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function todayIso(now = new Date()): string {
  const w = toZonedWallTime(now);
  return `${w.year}-${pad(w.month)}-${pad(w.day)}`;
}

export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function isoToCal(iso: string, kind: CalendarKind): CalDate {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  if (kind === "gregory") return { y, m, d };
  const j = gregorianToJalali(y, m, d);
  return { y: j.jy, m: j.jm, d: j.jd };
}

export function calToIso(c: CalDate, kind: CalendarKind): string {
  if (kind === "gregory") return `${c.y}-${pad(c.m)}-${pad(c.d)}`;
  const g = jalaliToGregorian(c.y, c.m, c.d);
  return `${g.gy}-${pad(g.gm)}-${pad(g.gd)}`;
}

export function monthLength(y: number, m: number, kind: CalendarKind): number {
  if (kind === "persian") return jalaliMonthLength(y, m);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** 0 = Sunday … 6 = Saturday */
export function weekdayOfIso(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function shiftMonth(y: number, m: number, delta: number): { y: number; m: number } {
  const index = y * 12 + (m - 1) + delta;
  return { y: Math.floor(index / 12), m: (index % 12) + 1 };
}

/** Weeks of the month as rows of ISO dates (null = padding), starting on `weekStart`. */
export function monthGrid(y: number, m: number, kind: CalendarKind, weekStart: number): (string | null)[][] {
  const first = calToIso({ y, m, d: 1 }, kind);
  const lead = (weekdayOfIso(first) - weekStart + 7) % 7;
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  const days = monthLength(y, m, kind);
  for (let d = 1; d <= days; d += 1) cells.push(calToIso({ y, m, d }, kind));
  while (cells.length % 7) cells.push(null);
  const rows: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}
