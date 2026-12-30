import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import type { Locale } from "@arya-hms/shared";
import { RenderSections } from "@/components/site/render-sections";
import { getSite } from "@/lib/site";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const site = await getSite(locale);
  const seo = site.pages.about?.seo;
  return pageMetadata({ locale, path: "/about", site, title: seo?.title ?? "", description: seo?.description ?? "", shareImage: seo?.shareImage });
}

export default async function AboutPage({ params }: Props) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  const site = await getSite(locale);
  return <RenderSections page={site.pages.about} ctx={{ site, locale }} />;
}
