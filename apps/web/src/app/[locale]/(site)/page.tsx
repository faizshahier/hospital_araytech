import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@arya-hms/shared";
import { JsonLd } from "@/components/site/json-ld";
import { RenderSections } from "@/components/site/render-sections";
import { Faq, faqJsonLd } from "@/components/site/sections/faq";
import { getSite } from "@/lib/site";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const site = await getSite(locale);
  const seo = site.pages.home?.seo;
  return pageMetadata({ locale, path: "/", site, title: seo?.title ?? "", description: seo?.description ?? "", shareImage: seo?.shareImage });
}

export default async function HomePage({ params }: Props) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  const [site, t] = await Promise.all([getSite(locale), getTranslations("faq")]);
  return (
    <>
      <RenderSections page={site.pages.home} ctx={{ site, locale }} showDoctors />
      <Faq faqs={site.faqs} tag={t("tag")} title={t("title")} />
      {site.faqs.length ? <JsonLd data={faqJsonLd(site.faqs)} /> : null}
    </>
  );
}
