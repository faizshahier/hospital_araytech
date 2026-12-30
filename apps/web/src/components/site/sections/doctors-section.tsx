import { getTranslations } from "next-intl/server";
import { GoArrowUpRight } from "react-icons/go";
import type { PublicDoctor } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import { Button } from "../button";
import { Photo } from "../photo";
import { Tag } from "../tag";

/** A doctor's card: photo, name, title, specialties, and links to the profile and booking. */
export async function DoctorCard({ doctor, headingLevel = "h3" }: { doctor: PublicDoctor; headingLevel?: "h2" | "h3" }) {
  const t = await getTranslations("doctorsPage");
  const Heading = headingLevel;
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-3xl bg-white shadow-sm transition-shadow hover:shadow-xl hover:shadow-navy/5">
      <Photo media={doctor.photo} className="aspect-[4/3.6]" sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw" />
      <div className="flex flex-1 flex-col p-6">
        <Heading className="text-lg font-semibold">
          <Link href={`/doctors/${doctor.slug}`} className="hover:text-blue">
            {doctor.name}
          </Link>
        </Heading>
        {doctor.title ? <p className="mt-1 text-sm text-gray">{doctor.title}</p> : null}
        {doctor.specialties.length ? (
          <ul className="mt-4 flex flex-wrap gap-1.5" aria-label={t("specialties")}>
            {doctor.specialties.map((s) => (
              <li key={s} className="rounded-full bg-lavender-light px-3 py-1 text-xs text-navy">
                {s}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center gap-4 pt-6">
          <Link href={`/doctors/${doctor.slug}`} className="inline-flex items-center gap-1 text-sm font-semibold text-blue hover:text-navy">
            {t("profile")}
            <span className="sr-only">: {doctor.name}</span>
            <GoArrowUpRight aria-hidden="true" className="rtl:-scale-x-100" />
          </Link>
          {doctor.onlineBooking ? (
            <Link href={`/contact?doctor=${doctor.slug}#booking`} className="text-sm font-semibold text-gray hover:text-blue">
              {t("book")}
              <span className="sr-only">: {doctor.name}</span>
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  );
}

/** "Our doctors" on the home page (only when at least one doctor is shown on the website). */
export async function DoctorsSection({ doctors }: { doctors: PublicDoctor[] }) {
  const t = await getTranslations("doctorsPage");
  if (!doctors.length) return null;
  const shown = doctors.slice(0, 4);
  return (
    <section className="panel" aria-labelledby="doctors-heading">
      <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
        <div>
          <Tag>{t("tag")}</Tag>
          <h2 id="doctors-heading" className="heading mt-6 max-w-xl">
            {t("sectionTitle")}
          </h2>
        </div>
        {doctors.length > shown.length || doctors.length > 1 ? (
          <Button href="/doctors" className="self-start sm:self-auto">
            {t("all")}
          </Button>
        ) : null}
      </div>
      <ul className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {shown.map((d) => (
          <li key={d.id}>
            <DoctorCard doctor={d} />
          </li>
        ))}
      </ul>
    </section>
  );
}
