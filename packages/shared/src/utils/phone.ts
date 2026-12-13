import { parsePhoneNumberFromString } from "libphonenumber-js/max";
import { toLatinDigits } from "./digits";

/**
 * Normalize a phone number typed by a user (Persian or Latin digits, spaces, dashes,
 * leading 0, +93 or 0093) to E.164, e.g. "۰۷۸۷ ۶۵۴ ۷۵۱" -> "+93787654751".
 * Returns null when the number is not valid. Afghanistan is the default region.
 */
export function normalizePhone(input: string, defaultRegion: "AF" = "AF"): string | null {
  const cleaned = toLatinDigits(input).trim().replace(/^00/, "+");
  if (!cleaned) return null;
  const parsed = parsePhoneNumberFromString(cleaned, defaultRegion);
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number; // E.164
}

export function isValidPhone(input: string): boolean {
  return normalizePhone(input) !== null;
}

/** Human-readable international format for display, e.g. "+93 78 765 4751". */
export function formatPhone(e164: string): string {
  const parsed = parsePhoneNumberFromString(e164);
  return parsed ? parsed.formatInternational() : e164;
}
