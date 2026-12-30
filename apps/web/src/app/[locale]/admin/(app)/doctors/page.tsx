"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { FaMagnifyingGlass, FaPlus, FaTags } from "react-icons/fa6";
import { DOCTOR_STATUS_FILTERS, PERMISSIONS, formatDigits, type DoctorStatusFilter, type Locale } from "@arya-hms/shared";
import { Link, useRouter } from "@/i18n/navigation";
import { useMe } from "@/lib/api/auth";
import { useDoctorList, useSpecialties } from "@/lib/api/doctors";
import { digitsFor, doctorName, localText } from "@/lib/format";
import { AvailabilityBadge, DoctorAvatar, useHoursLabel } from "@/components/admin/doctors/doctor-bits";
import { DoctorFormDialog } from "@/components/admin/doctors/doctor-form";
import { SpecialtiesDialog } from "@/components/admin/doctors/specialties-dialog";
import { Button } from "@/components/admin/ui/button";
import { Card, PageHeader } from "@/components/admin/ui/card";
import { Input, Select } from "@/components/admin/ui/field";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/admin/ui/states";

const PAGE_SIZE = 12;

export default function DoctorsPage() {
  const t = useTranslations("doctors");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const me = useMe();
  const digits = digitsFor(me.data, locale);
  const canManage = me.data?.permissions.includes(PERMISSIONS.DOCTORS_MANAGE);
  const hours = useHoursLabel();
  const specialties = useSpecialties();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [specialtyId, setSpecialtyId] = useState("");
  const [status, setStatus] = useState<DoctorStatusFilter | "">("");
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [managingSpecialties, setManagingSpecialties] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => {
      setQ(text.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [text]);

  const list = useDoctorList({ q, specialtyId, status: status || undefined, page, pageSize: PAGE_SIZE });
  const meta = list.data?.meta;
  const num = (n: number | string) => formatDigits(String(n), digits);
  const filtered = !!(q || specialtyId || status);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={t("title")}
        description={t("intro")}
        actions={
          canManage ? (
            <>
              <Button icon={<FaTags aria-hidden="true" />} onClick={() => setManagingSpecialties(true)}>
                {t("specialties")}
              </Button>
              <Button variant="primary" icon={<FaPlus aria-hidden="true" />} onClick={() => setAdding(true)}>
                {t("addDoctor")}
              </Button>
            </>
          ) : null
        }
      />
      <Card>
        <div className="mb-5 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
          <div className="relative">
            <FaMagnifyingGlass aria-hidden="true" className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <Input type="search" aria-label={t("search")} placeholder={t("searchPlaceholder")} value={text} onChange={(e) => setText(e.target.value)} className="ps-10" />
          </div>
          <Select aria-label={t("specialty")} value={specialtyId} onChange={(e) => { setSpecialtyId(e.target.value); setPage(1); }}>
            <option value="">{t("allSpecialties")}</option>
            {(specialties.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {localText(s.name, locale)}
              </option>
            ))}
          </Select>
          <Select aria-label={t("status")} value={status} onChange={(e) => { setStatus(e.target.value as DoctorStatusFilter | ""); setPage(1); }}>
            <option value="">{t("allStatuses")}</option>
            {DOCTOR_STATUS_FILTERS.map((s) => (
              <option key={s} value={s}>
                {t(`statusFilters.${s}`)}
              </option>
            ))}
          </Select>
        </div>

        {list.isPending ? (
          <LoadingBlock rows={4} />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => list.refetch()} />
        ) : list.data.data.length === 0 ? (
          <EmptyState
            title={filtered ? t("noResults") : t("empty")}
            text={filtered ? t("noResultsText") : t("emptyText")}
            action={canManage && !filtered ? <Button onClick={() => setAdding(true)}>{t("addDoctor")}</Button> : undefined}
          />
        ) : (
          <>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.data.data.map((d) => (
                <li key={d.id}>
                  <Link
                    href={`/admin/doctors/${d.id}`}
                    className={`glass-subtle flex h-full flex-col gap-3 rounded-[22px] p-4 transition hover:-translate-y-0.5 hover:shadow-[var(--glass-shadow-pop)] focus-visible:outline-2 ${d.isActive ? "" : "opacity-70"}`}
                  >
                    <div className="flex items-start gap-3">
                      <DoctorAvatar url={d.thumbUrl} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{doctorName(d, locale)}</p>
                        {locale !== "en" ? (
                          <p className="truncate text-xs text-muted" dir="ltr">
                            {d.nameLatin}
                          </p>
                        ) : null}
                        <p className="mt-0.5 truncate text-xs text-muted">{localText(d.professionalTitle, locale)}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {d.specialties.map((s) => (
                        <span key={s.id} className="rounded-full bg-[var(--well)] px-2.5 py-0.5 text-xs">
                          {localText(s.name, locale)}
                        </span>
                      ))}
                    </div>
                    <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted">
                      <AvailabilityBadge value={d.availability} />
                      <span>{d.todayHours.length ? hours(d.todayHours) : t("noHoursToday")}</span>
                    </div>
                    <div className="flex justify-between text-xs text-muted">
                      <span>{t("serviceCount", { count: d.serviceCount, n: num(d.serviceCount) })}</span>
                      <span>{t("upcomingCount", { count: d.upcomingAppointments, n: num(d.upcomingAppointments) })}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
            {meta && meta.totalPages > 1 ? (
              <nav aria-label={t("pagination")} className="mt-5 flex items-center justify-between gap-3 text-sm">
                <span className="text-muted">{t("pageOf", { page: num(meta.page), total: num(meta.totalPages), count: num(meta.total) })}</span>
                <div className="flex gap-2">
                  <Button size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    {t("previous")}
                  </Button>
                  <Button size="sm" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>
                    {t("next")}
                  </Button>
                </div>
              </nav>
            ) : null}
          </>
        )}
      </Card>
      {adding ? <DoctorFormDialog onClose={() => setAdding(false)} onSaved={(d) => router.push(`/admin/doctors/${d.id}`)} /> : null}
      {managingSpecialties ? <SpecialtiesDialog onClose={() => setManagingSpecialties(false)} /> : null}
    </div>
  );
}
