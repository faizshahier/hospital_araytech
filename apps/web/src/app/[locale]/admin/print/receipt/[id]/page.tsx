import type { Locale } from "@arya-hms/shared";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { ReceiptPrint } from "./receipt-print";

export const metadata: Metadata = { title: "Receipt", robots: { index: false, follow: false } };

/** English outpatient bill / receipt (Part G2): A5, or 80 mm for a thermal printer. Outside the admin shell. */
export default async function ReceiptPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ format?: string }>;
}) {
  const { locale, id } = await params;
  const { format } = await searchParams;
  setRequestLocale(locale as Locale);
  return <ReceiptPrint id={id} forced={format === "thermal" || format === "a5" ? format : undefined} />;
}
