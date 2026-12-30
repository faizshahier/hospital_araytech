import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { formatDigits, type Locale } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/site/button";
import { JsonLd } from "@/components/site/json-ld";
import { Photo } from "@/components/site/photo";
import { Tag } from "@/components/site/tag";
import { getDoctor, getSite, type Content } from "@/lib/site";
import { localeUrl, pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string; slug: string }> };

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const paragraphs = (text: string) =>
  text
    .split(/\n{2,}|\n/)
    .map((p) => p.trim())
    .filter(Boolean);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const [site, doctor] = await Promise.all([getSite(locale as Locale), getDoctor(locale as Locale, slug)]);
  if (!doctor) return {};
  const clinic = String(((site.globals.doctor ?? {}) as Content).name ?? "");
  return pageMetadata({
    locale: locale as Locale,
    path: `/doctors/${doctor.slug}`,
    site,
    title: clinic ? `${doctor.name} | ${clinic}` : doctor.name,
    description: [doctor.title, doctor.specialties.join(", ")].filter(Boolean).join(" · ") || doctor.bio.slice(0, 160),
    shareImage: doctor.photo ?? undefined,
  });
}

export default async function DoctorProfilePage({ params }: Props) {
  const { locale: rawLocale, slug } = await params;
  const locale = rawLocale as Locale;
  setRequestLocale(locale);
  const [doctor, t, tNav, tCal] = await Promise.all([getDoctor(locale, slug), getTranslations("doctorsPage"), getTranslations("nav"), getTranslations("calendar")]);
  if (!doctor) notFound();
  const digits = locale === "en" ? "latin" : "persian";
  const num = (v: string | number) => formatDigits(String(v), digits);
  const weekdays = tCal.raw("weekdays") as string[];
  // Saturday-first in Dari and Pashto, Sunday-first in English.
  const order = locale === "en" ? [0, 1, 2, 3, 4, 5, 6] : [6, 0, 1, 2, 3, 4, 5];
  const days = order
    .map((wd) => ({ wd, blocks: doctor.schedule.filter((b) => b.weekday === wd) }))
    .filter((d) => d.blocks.length);

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Physician",
        name: doctor.name,
        url: localeUrl(locale, `/doctors/${doctor.slug}`),
        image: doctor.photo?.url,
        medicalSpecialty: doctor.specialties,
        description: doctor.bio || undefined,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: tNav("home"), item: localeUrl(locale, "/") },
          { "@type": "ListItem", position: 2, name: tNav("doctors"), item: localeUrl(locale, "/doctors") },
          { "@type": "ListItem", position: 3, name: doctor.name, item: localeUrl(locale, `/doctors/${doctor.slug}`) },
        ],
      },
    ],
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <article className="panel grid items-start gap-14 lg:grid-cols-[1fr_1.25fr]">
        <div className="lg:sticky lg:top-28">
          <Photo media={doctor.photo} priority className="aspect-[4/4.6] rounded-3xl" sizes="(min-width: 1024px) 40vw, 100vw" />
        </div>
        <div>
          <Link href="/doctors" className="inline-flex items-center gap-2 text-sm text-gray hover:text-blue">
            <span aria-hidden="true" className="inline-block rtl:-scale-x-100">
              ←
            </span>
            {t("back")}
          </Link>
          <div className="mt-6">
            <Tag>{t("tag")}</Tag>
          </div>
          <h1 className="heading mt-6">{doctor.name}</h1>
          {locale !== "en" && doctor.nameLatin !== doctor.name ? (
            <p className="mt-2 text-gray" dir="ltr">
              {doctor.nameLatin}
            </p>
          ) : null}
          {doctor.title ? <p className="mt-4 text-lg text-gray">{doctor.title}</p> : null}
          {doctor.specialties.length ? (
            <ul className="mt-6 flex flex-wrap gap-2" aria-label={t("specialties")}>
              {doctor.specialties.map((s) => (
                <li key={s} className="rounded-full bg-lavender-light px-4 py-1.5 text-sm text-navy">
                  {s}
                </li>
              ))}
            </ul>
          ) : null}
          {doctor.experienceYears ? <p className="mt-6 font-semibold">{t("experience", { n: num(doctor.experienceYears), count: doctor.experienceYears })}</p> : null}

          {doctor.onlineBooking ? (
            <div className="mt-8">
              <Button href={`/contact?doctor=${doctor.slug}#booking`}>{t("bookWith")}</Button>
            </div>
          ) : null}

          {doctor.bio ? (
            <section className="mt-12" aria-labelledby="bio">
              <h2 id="bio" className="text-xl font-semibold">
                {t("about")}
              </h2>
              <div className="mt-4 space-y-3 leading-relaxed">
                {paragraphs(doctor.bio).map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </div>
            </section>
          ) : null}

          {doctor.qualifications ? (
            <section className="mt-10" aria-labelledby="qualifications">
              <h2 id="qualifications" className="text-xl font-semibold">
                {t("qualifications")}
              </h2>
              <ul className="mt-4 list-disc space-y-1.5 ps-5 leading-relaxed marker:text-blue">
                {paragraphs(doctor.qualifications).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {days.length ? (
            <section className="mt-10" aria-labelledby="hours">
              <h2 id="hours" className="text-xl font-semibold">
                {t("workingDays")}
              </h2>
              <dl className="mt-4 divide-y divide-navy/10 rounded-3xl bg-white px-6 shadow-sm">
                {days.map((d) => (
                  <div key={d.wd} className="flex flex-wrap justify-between gap-3 py-3 text-sm">
                    <dt className="font-medium">{weekdays[d.wd]}</dt>
                    <dd className="text-gray" dir="ltr">
                      {d.blocks.map((b) => `${num(hhmm(b.startMinute))}–${num(hhmm(b.endMinute))}`).join(", ")}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          {doctor.services.length ? (
            <section className="mt-10" aria-labelledby="doctor-services">
              <h2 id="doctor-services" className="text-xl font-semibold">
                {t("services")}
              </h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {doctor.services.map((s) => (
                  <li key={s.id} className="rounded-2xl bg-white p-5 shadow-sm">
                    <p className="font-medium">{s.name}</p>
                    {s.description ? <p className="mt-1.5 text-sm leading-relaxed text-gray">{s.description}</p> : null}
                    {s.durationMinutes ? <p className="mt-2 text-xs text-gray">{t("minutes", { n: num(s.durationMinutes) })}</p> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </article>
    </>
  );
}
