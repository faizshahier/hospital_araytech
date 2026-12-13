/**
 * English number words for printed receipts (Part G2):
 * "Received with thanks from Mr. X a sum of Afghani <Five Hundred> only".
 */
import { moneyToMinor } from "./money";

const ONES = [
  "Zero",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const SCALES: [bigint, string][] = [
  [1_000_000_000_000n, "Trillion"],
  [1_000_000_000n, "Billion"],
  [1_000_000n, "Million"],
  [1_000n, "Thousand"],
];

function underThousand(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
    n %= 100;
  }
  if (n >= 20) {
    const t = TENS[Math.floor(n / 10)]!;
    parts.push(n % 10 ? `${t}-${ONES[n % 10]}` : t);
  } else if (n > 0) {
    parts.push(ONES[n]!);
  }
  return parts.join(" ");
}

/** 1525 -> "One Thousand Five Hundred Twenty-Five". */
export function integerToWordsEn(value: bigint | number): string {
  let n = BigInt(value);
  if (n < 0n) return `Minus ${integerToWordsEn(-n)}`;
  if (n === 0n) return ONES[0]!;
  const parts: string[] = [];
  for (const [size, name] of SCALES) {
    if (n >= size) {
      parts.push(`${underThousand(Number(n / size))} ${name}`);
      n %= size;
    }
  }
  if (n > 0n) parts.push(underThousand(Number(n)));
  return parts.join(" ");
}

/** "525.50" -> "Five Hundred Twenty-Five and Fifty Puls" (1 Afghani = 100 puls). */
export function amountInWordsEn(amount: string): string {
  const minor = moneyToMinor(amount);
  const abs = minor < 0n ? -minor : minor;
  const whole = integerToWordsEn(abs / 100n);
  const puls = Number(abs % 100n);
  const text = puls ? `${whole} and ${integerToWordsEn(puls)} Puls` : whole;
  return minor < 0n ? `Minus ${text}` : text;
}
