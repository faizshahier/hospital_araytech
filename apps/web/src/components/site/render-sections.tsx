import { getTranslations } from "next-intl/server";
import { Fragment } from "react";
import { LOCALE_INFO, type Locale, type PublicPage, type PublicSection, type PublicSite } from "@arya-hms/shared";
import { getDoctors, type Content } from "@/lib/site";
import { AboutIntro } from "./sections/about-intro";
import { Booking } from "./sections/booking";
import { BrainSection } from "./sections/brain-section";
import { Credentials } from "./sections/credentials";
import { DoctorsSection } from "./sections/doctors-section";
import { Faq } from "./sections/faq";
import { Hero } from "./sections/hero";
import { ServicesList } from "./sections/services-list";
import { WhyUs } from "./sections/why-us";

interface Ctx {
  site: PublicSite;
  locale: Locale;
}

/**
 * Renders a page's CMS sections in their CMS order. Unknown section types are skipped, so the CMS can add
 * new types without breaking the site.
 */
export async function RenderSections({
  page,
  ctx,
  servicesHeading = "h2",
  showDoctors = false,
}: {
  page: PublicPage | undefined;
  ctx: Ctx;
  servicesHeading?: "h1" | "h2";
  /** Show "Our doctors" just before the booking form (home page). */
  showDoctors?: boolean;
}) {
  if (!page) return null;
  const t = await getTranslations("servicesPage");
  const tFaq = await getTranslations("faq");
  const { site, locale } = ctx;
  const doctor = (site.globals.doctor ?? {}) as Content;
  const rtl = LOCALE_INFO[locale].dir === "rtl";
  const hasBooking = page.sections.some((s) => s.type === "booking");
  const doctors = hasBooking || showDoctors ? await getDoctors(locale) : [];

  const render = (s: PublicSection) => {
    const c = s.content as Content;
    switch (s.type) {
      case "hero":
        return (
          <Hero
            key={s.key}
            content={c}
            doctorTitle={String(doctor.title ?? "")}
            badgeText={String((site.globals.badge as Content | undefined)?.text ?? "")}
            rtl={rtl}
            memberships={site.credentials.filter((x) => x.kind === "membership")}
            photo={s.media.photo}
            secondaryPhoto={s.media.secondary}
          />
        );
      case "about_intro":
        return <AboutIntro key={s.key} content={c} full={s.data.variant === "full"} photo={s.media.photo} />;
      case "why_us":
        return <WhyUs key={s.key} content={c} icons={(s.data.icons as string[] | undefined) ?? []} photo={s.media.photo} />;
      case "brain":
        return <BrainSection key={s.key} content={c} />;
      case "services_list":
        return (
          <ServicesList
            key={s.key}
            content={c}
            services={site.services}
            hospital={String(doctor.hospital ?? "")}
            detailsLabel={t("details")}
            photo={s.media.photo}
            headingLevel={servicesHeading}
          />
        );
      case "credentials":
        return <Credentials key={s.key} content={c} credentials={site.credentials} />;
      case "booking":
        return (
          <Fragment key={s.key}>
            {showDoctors ? <DoctorsSection doctors={doctors} /> : null}
            <Booking content={c} whatsapp={site.settings.contact.whatsapp} photo={s.media.photo} doctors={doctors} />
          </Fragment>
        );
      case "faq":
        return <Faq key={s.key} faqs={site.faqs} tag={c.tag ?? tFaq("tag")} title={c.title ?? tFaq("title")} />;
      default:
        return null;
    }
  };

  return <>{page.sections.map(render)}</>;
}
