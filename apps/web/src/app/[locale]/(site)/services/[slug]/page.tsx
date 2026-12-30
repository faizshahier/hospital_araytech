import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { GoArrowUpRight } from "react-icons/go";
import type { Locale } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/site/button";
import { CmsIcon } from "@/components/site/icons";
import { JsonLd } from "@/components/site/json-ld";
import { Photo } from "@/components/site/photo";
import { Tag } from "@/components/site/tag";
import { getSite, type Content } from "@/lib/site";
import { localeUrl, pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const site = await getSite(locale as Locale);
  const service = site.services.find((s) => s.slug === slug);
  if (!service) return {};
  const doctor = (site.globals.doctor ?? {}) as Content;
  return pageMetadata({
    locale: locale as Locale,
    path: `/services/${slug}`,
    site,
    title: `${service.title} | ${doctor.name}`,
    description: service.summary ?? "",
    shareImage: service.media,
  });
}

export default async function ServiceDetailPage({ params }: Props) {
  const { locale: rawLocale, slug } = await params;
  const locale = rawLocale as Locale;
  setRequestLocale(locale);
  const [site, t, tNav] = await Promise.all([getSite(locale), getTranslations("servicesPage"), getTranslations("nav")]);
  const service = site.services.find((s) => s.slug === slug);
  if (!service) notFound();
  const doctor = (site.globals.doctor ?? {}) as Content;
  const servicesTag = String((site.pages.services?.sections[0]?.content as Content | undefined)?.tag ?? tNav("services"));
  const paragraphs = (service.body ?? "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const others = site.services.filter((s) => s.slug !== slug);

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "MedicalWebPage",
        name: service.title,
        description: service.summary ?? undefined,
        url: localeUrl(locale, `/services/${slug}`),
        about: { "@type": "MedicalSpecialty", name: service.title },
        author: { "@type": "Physician", name: doctor.name },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: tNav("home"), item: localeUrl(locale, "/") },
          { "@type": "ListItem", position: 2, name: tNav("services"), item: localeUrl(locale, "/services") },
          { "@type": "ListItem", position: 3, name: service.title, item: localeUrl(locale, `/services/${slug}`) },
        ],
      },
    ],
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <article className="panel grid items-start gap-14 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <Link href="/services" className="inline-flex items-center gap-2 text-sm text-gray hover:text-blue">
            <span aria-hidden="true" className="inline-block rtl:-scale-x-100">
              ←
            </span>
            {t("back")}
          </Link>
          <div className="mt-6">
            <Tag>{servicesTag}</Tag>
          </div>
          <h1 className="heading mt-6 flex items-center gap-4">
            <span aria-hidden="true" className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-lavender-light text-2xl text-blue">
              <CmsIcon name={service.icon} />
            </span>
            {service.title}
          </h1>
          {service.summary ? <p className="mt-6 text-lg leading-relaxed text-gray">{service.summary}</p> : null}
          {paragraphs.length ? (
            <div className="mt-6 space-y-4 leading-relaxed">
              {paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          ) : null}
          <div className="mt-10">
            <Button href="/contact#booking">{t("book")}</Button>
          </div>
        </div>
        <Photo media={service.media} className="aspect-[4/3] rounded-3xl" sizes="(min-width: 1024px) 40vw, 100vw" />
      </article>

      {others.length ? (
        <section className="panel bg-white shadow-sm" aria-labelledby="other-services">
          <h2 id="other-services" className="text-2xl font-semibold">
            {t("otherServices")}
          </h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-3">
            {others.map((s) => (
              <li key={s.slug}>
                <Link href={`/services/${s.slug}`} className="group flex h-full items-center justify-between gap-3 rounded-2xl bg-page p-5 hover:bg-lavender-light">
                  <span className="font-medium group-hover:text-blue">{s.title}</span>
                  <GoArrowUpRight aria-hidden="true" className="shrink-0 rtl:-scale-x-100" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
