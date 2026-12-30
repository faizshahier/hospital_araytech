"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { FaMagnifyingGlass, FaUserPlus } from "react-icons/fa6";
import { PERMISSIONS, SEX, formatDigits, type Locale } from "@arya-hms/shared";
import { Link, useRouter } from "@/i18n/navigation";
import { useMe } from "@/lib/api/auth";
import { usePatients } from "@/lib/api/clinic";
import { dayLabel, digitsFor, kabulDate, patientName } from "@/lib/format";
import { RegisterPatientDialog } from "@/components/admin/clinic/patient-dialogs";
import { Button } from "@/components/admin/ui/button";
import { Card, PageHeader } from "@/components/admin/ui/card";
import { Input, Select } from "@/components/admin/ui/field";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/admin/ui/states";

const PAGE_SIZE = 20;

export default function PatientsPage() {
  const t = useTranslations("patients");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const me = useMe();
  const digits = digitsFor(me.data, locale);
  const canCreate = me.data?.permissions.includes(PERMISSIONS.PATIENTS_CREATE);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [sex, setSex] = useState("");
  const [sort, setSort] = useState("-createdAt");
  const [page, setPage] = useState(1);
  const [registering, setRegistering] = useState(false);

  // Search as you type, after a short pause.
  useEffect(() => {
    const id = setTimeout(() => {
      setQ(text.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [text]);

  const list = usePatients({ q, sex, sort, page, pageSize: PAGE_SIZE });
  const meta = list.data?.meta;
  const num = (n: number | string) => formatDigits(String(n), digits);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={t("title")}
        description={t("intro")}
        actions={
          canCreate ? (
            <Button variant="primary" icon={<FaUserPlus aria-hidden="true" />} onClick={() => setRegistering(true)}>
              {t("register")}
            </Button>
          ) : null
        }
      />
      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
          <div className="relative">
            <FaMagnifyingGlass aria-hidden="true" className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <Input type="search" aria-label={t("search")} placeholder={t("searchPlaceholder")} value={text} onChange={(e) => setText(e.target.value)} className="ps-10" />
          </div>
          <Select aria-label={t("fields.sex")} value={sex} onChange={(e) => { setSex(e.target.value); setPage(1); }}>
            <option value="">{t("allSexes")}</option>
            {SEX.map((s) => (
              <option key={s} value={s}>
                {t(`sexes.${s}`)}
              </option>
            ))}
          </Select>
          <Select aria-label={t("sort")} value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="-createdAt">{t("sortNewest")}</option>
            <option value="name">{t("sortName")}</option>
            <option value="code">{t("sortCode")}</option>
          </Select>
        </div>

        {list.isPending ? (
          <LoadingBlock rows={6} />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => list.refetch()} />
        ) : list.data.data.length === 0 ? (
          <EmptyState
            title={q ? t("noResults") : t("empty")}
            text={q ? t("noResultsText") : undefined}
            action={canCreate ? <Button onClick={() => setRegistering(true)}>{t("register")}</Button> : undefined}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-sm">
                <caption className="sr-only">{t("title")}</caption>
                <thead>
                  <tr className="border-b border-border text-start text-muted">
                    <th scope="col" className="py-2.5 text-start font-medium">{t("fields.patientCode")}</th>
                    <th scope="col" className="py-2.5 text-start font-medium">{t("fields.name")}</th>
                    <th scope="col" className="py-2.5 text-start font-medium">{t("ageSex")}</th>
                    <th scope="col" className="py-2.5 text-start font-medium">{t("fields.phone")}</th>
                    <th scope="col" className="py-2.5 text-start font-medium">{t("registeredOn")}</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.data.map((p) => (
                    <tr
                      key={p.id}
                      className="cursor-pointer border-b border-border/60 transition hover:bg-foreground/5"
                      onClick={() => router.push(`/admin/patients/${p.id}`)}
                    >
                      <td className="py-3 font-mono text-xs" dir="ltr">
                        <Link href={`/admin/patients/${p.id}`} className="hover:text-primary" onClick={(e) => e.stopPropagation()}>
                          {p.patientCode}
                        </Link>
                      </td>
                      <td className="py-3">
                        <span className="font-medium">{patientName(p, locale)}</span>
                        {locale !== "en" && p.nameLocal ? (
                          <span className="ms-2 text-xs text-muted" dir="ltr">
                            {p.nameLatin}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3">
                        {p.ageYears !== null ? `${p.ageIsEstimated ? "~" : ""}${num(p.ageYears)}` : "—"} / {t(`sexShort.${p.sex}` as "sexShort.male")}
                      </td>
                      <td className="py-3" dir="ltr">
                        {p.phone ?? "—"}
                      </td>
                      <td className="py-3 text-muted">{dayLabel(kabulDate(p.createdAt), locale, digits)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {meta && meta.totalPages > 1 ? (
              <nav aria-label={t("pagination")} className="mt-4 flex items-center justify-between gap-3 text-sm">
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
      <RegisterPatientDialog open={registering} onClose={() => setRegistering(false)} onCreated={(p) => router.push(`/admin/patients/${p.id}`)} />
    </div>
  );
}
