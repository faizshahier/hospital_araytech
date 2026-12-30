import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@arya-hms/shared";
import { Tag } from "@/components/site/tag";
import { DoctorCard } from "@/components/site/sections/doctors-section";
import { getDoctors, getSite, type Content } from "@/lib/site";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const [site, t] = await Promise.all([getSite(locale), getTranslations({ locale, namespace: "doctorsPage" })]);
  const clinic = String(((site.globals.doctor ?? {}) as Content).name ?? "");
  return pageMetadata({ locale, path: "/doctors", site, title: clinic ? `${t("title")} | ${clinic}` : t("title"), description: t("intro") });
}

export default async function DoctorsPage({ params }: Props) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  const [doctors, t] = await Promise.all([getDoctors(locale), getTranslations("doctorsPage")]);
  return (
    <section className="panel" aria-labelledby="doctors-title">
      <Tag>{t("tag")}</Tag>
      <h1 id="doctors-title" className="heading mt-6 max-w-2xl">
        {t("title")}
      </h1>
      <p className="mt-6 max-w-2xl text-lg leading-relaxed text-gray">{t("intro")}</p>
      {doctors.length ? (
        <ul className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {doctors.map((d) => (
            <li key={d.id}>
              <DoctorCard doctor={d} headingLevel="h2" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-14 rounded-3xl bg-white p-8 text-gray shadow-sm">{t("empty")}</p>
      )}
    </section>
  );
}
