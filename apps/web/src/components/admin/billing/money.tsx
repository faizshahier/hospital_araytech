"use client";

import { useLocale } from "next-intl";
import { forwardRef } from "react";
import { formatMoney, normalizeMoney, type Locale } from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { digitsFor } from "@/lib/format";
import { Input } from "../ui/field";

/** Formats decimal strings as AFN in the user's language and digit style. */
export function useMoney() {
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  return (value: string | null | undefined, withCurrency = true) => formatMoney(value ?? "0", locale, { digits, withCurrency });
}

export function Money({ value, className = "", strong }: { value: string; className?: string; strong?: boolean }) {
  const fmt = useMoney();
  const Tag = strong ? "b" : "span";
  return <Tag className={`tabular-nums whitespace-nowrap ${className}`}>{fmt(value)}</Tag>;
}

/** Text input for money: accepts Persian or Latin digits and separators; the server normalises it. */
export const MoneyInput = forwardRef<HTMLInputElement, Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">>(function MoneyInput(props, ref) {
  return <Input ref={ref} inputMode="decimal" dir="ltr" autoComplete="off" {...props} className={`tabular-nums ${props.className ?? ""}`} />;
});

/** Canonical "1250.00", or null when the text is not a valid amount. */
export const parseMoney = (text: string): string | null => (text.trim() ? normalizeMoney(text) : null);
