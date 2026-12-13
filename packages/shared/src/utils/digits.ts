import type { DigitStyle } from "../enums";

const PERSIAN = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC = "٠١٢٣٤٥٦٧٨٩";

/** Convert Persian (۰-۹) and Arabic-Indic (٠-٩) digits to Latin 0-9. Other characters are kept. */
export function toLatinDigits(input: string): string {
  return input.replace(/[۰-۹٠-٩]/g, (ch) => {
    const p = PERSIAN.indexOf(ch);
    return String(p >= 0 ? p : ARABIC.indexOf(ch));
  });
}

/** Convert Latin digits to Persian (Eastern Arabic) digits, as used in Dari and Pashto. */
export function toPersianDigits(input: string): string {
  return input.replace(/[0-9]/g, (d) => PERSIAN[Number(d)] ?? d);
}

export function formatDigits(input: string | number, style: DigitStyle): string {
  const s = String(input);
  return style === "persian" ? toPersianDigits(s) : toLatinDigits(s);
}

/** Unicode numbering system name for Intl APIs. */
export function numberingSystem(style: DigitStyle): "latn" | "arabext" {
  return style === "persian" ? "arabext" : "latn";
}
