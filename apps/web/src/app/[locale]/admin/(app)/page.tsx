import type { Locale } from "@dockter/shared";
import { setRequestLocale } from "next-intl/server";
import { DashboardHome } from "./dashboard-home";

export default async function AdminHomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  return <DashboardHome />;
}
