import { REPORT_TYPES, type Locale, type ReportType } from "@arya-hms/shared";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { ReportPrint } from "./report-print";

export const metadata: Metadata = { title: "Report", robots: { index: false, follow: false } };

/** A4 report in the user's language. The PDF export is made by opening this page in a headless browser. */
export default async function ReportPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ type?: string; from?: string; to?: string }>;
}) {
  const { locale } = await params;
  const q = await searchParams;
  setRequestLocale(locale as Locale);
  const type = (REPORT_TYPES as readonly string[]).includes(q.type ?? "") ? (q.type as ReportType) : "summary";
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const from = q.from && iso.test(q.from) ? q.from : new Date().toISOString().slice(0, 10);
  const to = q.to && iso.test(q.to) ? q.to : from;
  return <ReportPrint type={type} from={from} to={to} locale={locale as Locale} />;
}
