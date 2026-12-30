import { LOCALE_INFO, PERMISSIONS, formatDate, formatDigits, type DigitStyle, type Locale } from "@arya-hms/shared";
import { isoToCal } from "@/lib/calendar";

const MONTHS_FA = ["حمل", "ثور", "جوزا", "سرطان", "اسد", "سنبله", "میزان", "عقرب", "قوس", "جدی", "دلو", "حوت"];
const MONTHS_PS = ["وری", "غویی", "غبرګولی", "چنګاښ", "زمری", "وږی", "تله", "لړم", "لیندۍ", "مرغومی", "سلواغه", "کب"];
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-11-24" → "3 قوس 1405" (fa/ps) or "24 Nov 2026" (en). */
export function isoToCalLabel(iso: string, locale: Locale, digits: DigitStyle): string {
  const kind = LOCALE_INFO[locale].calendar;
  const c = isoToCal(iso, kind);
  const months = locale === "fa" ? MONTHS_FA : locale === "ps" ? MONTHS_PS : MONTHS_EN;
  return formatDigits(`${c.d} ${months[c.m - 1]} ${c.y}`, digits);
}

export { PERMISSIONS, formatDate, formatDigits };
export type { Locale };
