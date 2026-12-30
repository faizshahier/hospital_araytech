"use client";

import { useLocale, useTranslations } from "next-intl";
import { FaArrowRight } from "react-icons/fa6";
import { formatDigits, type Locale } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import { useMe } from "@/lib/api/auth";
import { useDoctorList } from "@/lib/api/doctors";
import { digitsFor, doctorName, localText } from "@/lib/format";
import { AvailabilityBadge, DoctorAvatar, useHoursLabel } from "../doctors/doctor-bits";
import { Card } from "../ui/card";
import { EmptyState, ErrorState, LoadingBlock } from "../ui/states";

/** Reception's view of who works today: availability, today's hours and how many are booked ahead. */
export function DoctorsToday() {
  const t = useTranslations("appointments");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const hours = useHoursLabel();
  const list = useDoctorList({ status: "active", pageSize: 100 });
  const order = { available: 0, off_today: 1, on_leave: 2, inactive: 3 } as const;

  return (
    <Card>
      <p className="mb-4 max-w-2xl text-sm text-muted">{t("doctorsTodayHelp")}</p>
      {list.isPending ? (
        <LoadingBlock rows={3} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : list.data.data.length === 0 ? (
        <EmptyState title={t("noDoctors")} />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...list.data.data]
            .sort((a, b) => order[a.availability] - order[b.availability])
            .map((d) => (
              <li key={d.id} className="glass-subtle flex flex-col gap-3 rounded-2xl p-4 text-sm">
                <div className="flex items-start gap-3">
                  <DoctorAvatar url={d.thumbUrl} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{doctorName(d, locale)}</p>
                    <p className="truncate text-xs text-muted">{d.specialties.map((s) => localText(s.name, locale)).join(locale === "en" ? ", " : "، ") || localText(d.professionalTitle, locale)}</p>
                  </div>
                  <AvailabilityBadge value={d.availability} />
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-muted">{t("todayHours")}</dt>
                    <dd className="mt-0.5 font-medium" dir="ltr">
                      {d.todayHours.length ? hours(d.todayHours) : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t("upcoming")}</dt>
                    <dd className="mt-0.5 font-medium">{formatDigits(String(d.upcomingAppointments), digits)}</dd>
                  </div>
                </dl>
                <Link href={`/admin/doctors/${d.id}`} className="mt-auto inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline">
                  {t("openDoctor")} <FaArrowRight aria-hidden="true" className="rtl:rotate-180" />
                </Link>
              </li>
            ))}
        </ul>
      )}
    </Card>
  );
}
