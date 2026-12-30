import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { GoArrowUpRight } from "react-icons/go";
import type { Locale } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import { CmsIcon } from "@/components/site/icons";
import { RenderSections } from "@/components/site/render-sections";
import { Booking } from "@/components/site/sections/booking";
import { getSection, getSite, type Content } from "@/lib/site";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const site = await getSite(locale);
  const seo = site.pages.services?.seo;
  return pageMetadata({ locale, path: "/services", site, title: seo?.title ?? "", description: seo?.description ?? "", shareImage: seo?.shareImage });
}

export default async function ServicesPage({ params }: Props) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  const [site, t] = await Promise.all([getSite(locale), getTranslations("servicesPage")]);
  const booking = getSection(site.pages.contact, "booking") ?? getSection(site.pages.home, "booking");

  return (
    <>
      <RenderSections page={site.pages.services} ctx={{ site, locale }} servicesHeading="h1" />

      {/* One card per service, each linking to its own page (also gives search engines a plain link to every service). */}
      <section className="panel bg-white shadow-sm" aria-labelledby="all-services">
        <h2 id="all-services" className="text-2xl font-semibold">
          {t("allServices")}
        </h2>
        <ul className="mt-8 grid gap-5 sm:grid-cols-2">
          {site.services.map((s) => {
            return (
              <li key={s.slug}>
                <Link
                  href={`/services/${s.slug}`}
                  className="group flex h-full flex-col rounded-3xl bg-page p-7 transition hover:bg-lavender-light"
                >
                  <span aria-hidden="true" className="grid h-12 w-12 place-items-center rounded-full bg-white text-xl text-blue shadow-sm">
                    <CmsIcon name={s.icon} />
                  </span>
                  <span className="mt-5 flex items-center gap-2 text-lg font-semibold group-hover:text-blue">
                    {s.title}
                    <GoArrowUpRight aria-hidden="true" className="rtl:-scale-x-100" />
                  </span>
                  <span className="mt-2 text-sm leading-relaxed text-gray">{s.summary}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {booking ? (
        <Booking content={booking.content as Content} whatsapp={site.settings.contact.whatsapp} photo={booking.media.photo} />
      ) : null}
    </>
  );
}
