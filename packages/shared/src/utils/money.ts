/**
 * Money is always handled as a decimal string with two fractional digits ("1250.00"), never as a float.
 * The database stores Decimal(14,2) in AFN.
 */
import type { DigitStyle } from "../enums";
import type { Locale } from "../locales";
import { numberingSystem, toLatinDigits } from "./digits";

export const DEFAULT_CURRENCY = "AFN";
const MONEY_RE = /^-?\d{1,12}(\.\d{1,2})?$/;

/** Validate and normalize user input ("۱۲۵۰", "1,250.5") into a canonical decimal string ("1250.50"). */
export function normalizeMoney(input: string | number): string | null {
  const s = toLatinDigits(String(input)).replace(/[,\s٬]/g, "").replace("٫", ".");
  if (!MONEY_RE.test(s)) return null;
  const negative = s.startsWith("-");
  const [int = "0", frac = ""] = s.replace("-", "").split(".");
  const value = `${BigInt(int)}.${frac.padEnd(2, "0")}`;
  return negative && value !== "0.00" ? `-${value}` : value;
}

/** Integer number of puls (1/100 AFN) — use for exact arithmetic in tests and helpers. */
export function moneyToMinor(value: string): bigint {
  const normalized = normalizeMoney(value);
  if (normalized === null) throw new RangeError(`Invalid money value: ${value}`);
  const negative = normalized.startsWith("-");
  const [int, frac] = normalized.replace("-", "").split(".") as [string, string];
  const minor = BigInt(int) * 100n + BigInt(frac);
  return negative ? -minor : minor;
}

export function minorToMoney(minor: bigint): string {
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  const s = `${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
  return negative ? `-${s}` : s;
}

export function addMoney(...values: string[]): string {
  return minorToMoney(values.reduce((sum, v) => sum + moneyToMinor(v), 0n));
}

export function subtractMoney(a: string, b: string): string {
  return minorToMoney(moneyToMinor(a) - moneyToMinor(b));
}

export interface FormatMoneyOptions {
  digits?: DigitStyle;
  currency?: string;
  /** Show the currency label (default true). */
  withCurrency?: boolean;
}

/** "1250.00" -> "1,250.00 AFN" (en) or "۱٬۲۵۰٫۰۰ ؋" (fa/ps with Persian digits). */
export function formatMoney(value: string, locale: Locale, opts: FormatMoneyOptions = {}): string {
  const normalized = normalizeMoney(value);
  if (normalized === null) throw new RangeError(`Invalid money value: ${value}`);
  const digits = opts.digits ?? (locale === "en" ? "latin" : "persian");
  const intlLocale = locale === "en" ? "en-US" : locale === "fa" ? "fa-AF" : "ps-AF";
  const fmt = new Intl.NumberFormat(intlLocale, {
    numberingSystem: numberingSystem(digits),
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  // Intl.NumberFormat accepts decimal strings exactly (no float rounding).
  const number = fmt.format(normalized as unknown as number);
  if (opts.withCurrency === false) return number;
  const currency = opts.currency ?? DEFAULT_CURRENCY;
  if (locale === "en") return `${number} ${currency}`;
  return `${number} ${currency === "AFN" ? "؋" : currency}`;
}
