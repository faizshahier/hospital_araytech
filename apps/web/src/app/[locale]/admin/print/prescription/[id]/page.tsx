import type { Locale } from "@arya-hms/shared";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { PrescriptionPrint } from "./prescription-print";

export const metadata: Metadata = { title: "Prescription", robots: { index: false, follow: false } };

/** English A4 prescription (Part G1), printed from the browser. Outside the admin shell so nothing else prints. */
export default async function PrescriptionPrintPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale as Locale);
  return <PrescriptionPrint id={id} />;
}
