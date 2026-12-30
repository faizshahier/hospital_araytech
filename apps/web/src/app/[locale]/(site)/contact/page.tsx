import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@arya-hms/shared";
import { JsonLd } from "@/components/site/json-ld";
import { Booking } from "@/components/site/sections/booking";
import { ContactInfo } from "@/components/site/sections/contact-info";
import { Faq, faqJsonLd } from "@/components/site/sections/faq";
import { getDoctors, getSection, getSite, type Content } from "@/lib/site";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const site = await getSite(locale);
  const seo = site.pages.contact?.seo;
  return pageMetadata({ locale, path: "/contact", site, title: seo?.title ?? "", description: seo?.description ?? "", shareImage: seo?.shareImage });
}

export default async function ContactPage({ params }: Props) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  const [site, t, doctors] = await Promise.all([getSite(locale), getTranslations("faq"), getDoctors(locale)]);
  const info = getSection(site.pages.contact, "contact_info");
  const booking = getSection(site.pages.contact, "booking");

  return (
    <>
      <ContactInfo site={site} content={(info?.content ?? {}) as Content} locale={locale} />
      {booking ? (
        <Booking content={booking.content as Content} whatsapp={site.settings.contact.whatsapp} photo={booking.media.photo} doctors={doctors} />
      ) : null}
      <Faq faqs={site.faqs} tag={t("tag")} title={t("title")} />
      {site.faqs.length ? <JsonLd data={faqJsonLd(site.faqs)} /> : null}
    </>
  );
}
