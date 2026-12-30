"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { FaChevronLeft, FaChevronRight, FaPen, FaPlus } from "react-icons/fa6";
import { PERMISSIONS, formatDigits, medicineLabel, type Locale, type MedicineView } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import { useMe } from "@/lib/api/auth";
import { useDoctors } from "@/lib/api/clinic";
import { useMedicines, useSaveMedicine, useVisits } from "@/lib/api/medical";
import { useRuntimeMessage } from "@/lib/use-message";
import { addDays, dayLabel, digitsFor, kabulDate, patientName, timeLabel } from "@/lib/format";
import { MedicineDialog } from "@/components/admin/medical/medicine-dialog";
import { Badge } from "@/components/admin/ui/badge";
import { Button, IconButton } from "@/components/admin/ui/button";
import { Card, PageHeader } from "@/components/admin/ui/card";
import { Input, Label, Select, Switch } from "@/components/admin/ui/field";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/admin/ui/states";
import { Tabs } from "@/components/admin/ui/tabs";
import { useToast } from "@/components/admin/ui/toast";

function VisitQueue() {
  const t = useTranslations("medical");
  const tp = useTranslations("patients");
  const locale = useLocale() as Locale;
  const me = useMe();
  const digits = digitsFor(me.data, locale);
  const doctors = useDoctors();
  const [today] = useState(() => kabulDate(new Date()));
  const [date, setDate] = useState(today);
  const [doctorId, setDoctorId] = useState("");
  const [status, setStatus] = useState("");
  const visits = useVisits({ date, doctorId, status });
  const rtl = locale !== "en";

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-1">
          <IconButton label={t("previousDay")} onClick={() => setDate((d) => addDays(d, -1))}>
            {rtl ? <FaChevronRight aria-hidden="true" /> : <FaChevronLeft aria-hidden="true" />}
          </IconButton>
          <Button size="sm" variant={date === today ? "primary" : "secondary"} onClick={() => setDate(today)}>
            {t("today")}
          </Button>
          <IconButton label={t("nextDay")} onClick={() => setDate((d) => addDays(d, 1))}>
            {rtl ? <FaChevronLeft aria-hidden="true" /> : <FaChevronRight aria-hidden="true" />}
          </IconButton>
          <h2 className="ms-2 font-semibold" aria-live="polite">
            {dayLabel(date, locale, digits)}
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <div>
            <Label htmlFor="q-doctor" className="sr-only">
              {t("consultant")}
            </Label>
            <Select id="q-doctor" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
              <option value="">{t("allDoctors")}</option>
              {doctors.data?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nameLatin}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="q-status" className="sr-only">
              {t("visitStatus")}
            </Label>
            <Select id="q-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{t("allStatuses")}</option>
              {(["open", "closed", "cancelled"] as const).map((s) => (
                <option key={s} value={s}>
                  {tp(`visitStatus.${s}`)}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>
      {visits.isPending ? (
        <LoadingBlock rows={4} />
      ) : visits.isError ? (
        <ErrorState error={visits.error} onRetry={() => visits.refetch()} />
      ) : !visits.data.length ? (
        <EmptyState title={t("noVisits")} text={t("noVisitsText")} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="text-xs text-muted">
              <tr className="text-start">
                <th className="py-2 pe-3 text-start font-medium">{t("time")}</th>
                <th className="py-2 pe-3 text-start font-medium">{t("visitNo")}</th>
                <th className="py-2 pe-3 text-start font-medium">{tp("fields.name")}</th>
                <th className="py-2 pe-3 text-start font-medium">{t("consultant")}</th>
                <th className="py-2 pe-3 text-start font-medium">{t("visitStatus")}</th>
                <th className="py-2 text-start font-medium">{t("prescription")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visits.data.map((v) => (
                <tr key={v.id} className="hover:bg-foreground/5">
                  <td className="py-2.5 pe-3">{timeLabel(v.registeredAt, digits)}</td>
                  <td className="py-2.5 pe-3 font-mono" dir="ltr">
                    {v.visitNo}
                  </td>
                  <td className="py-2.5 pe-3">
                    <Link href={`/admin/visits/${v.id}`} className="font-medium hover:text-primary">
                      {patientName(v.patient, locale)}
                    </Link>
                    <span className="ms-2 font-mono text-xs text-muted" dir="ltr">
                      {v.patient.patientCode}
                    </span>
                  </td>
                  <td className="py-2.5 pe-3" dir="ltr">
                    {v.consultant.nameLatin}
                  </td>
                  <td className="py-2.5 pe-3">
                    <Badge tone={v.status === "open" ? "info" : "neutral"}>{tp(`visitStatus.${v.status}`)}</Badge>
                  </td>
                  <td className="py-2.5">{v.hasPrescription ? <Badge tone="success">{t("written")}</Badge> : <span className="text-muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-muted">{t("visitCount", { count: formatDigits(visits.data.length, digits) })}</p>
        </div>
      )}
    </Card>
  );
}

function MedicineCatalog() {
  const t = useTranslations("medical");
  const me = useMe();
  const toast = useToast();
  const message = useRuntimeMessage();
  const canCreate = me.data?.permissions.includes(PERMISSIONS.MEDICAL_CREATE) ?? false;
  const canEdit = me.data?.permissions.includes(PERMISSIONS.MEDICAL_UPDATE) ?? false;
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<MedicineView | "new" | null>(null);
  const save = useSaveMedicine();
  useEffect(() => {
    const h = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(h);
  }, [text]);
  const list = useMedicines({ q, includeInactive: showInactive, limit: 100 });

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-72 max-w-full">
            <Label htmlFor="med-search">{t("searchCatalog")}</Label>
            <Input id="med-search" type="search" dir="ltr" placeholder={t("medicineSearch")} value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <label className="flex h-11 items-center gap-2 text-sm">
            <Switch checked={showInactive} onChange={setShowInactive} label={t("showInactive")} />
            {t("showInactive")}
          </label>
        </div>
        {canCreate ? (
          <Button variant="primary" icon={<FaPlus aria-hidden="true" />} onClick={() => setEditing("new")}>
            {t("addMedicine")}
          </Button>
        ) : null}
      </div>
      {list.isPending ? (
        <LoadingBlock rows={5} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !list.data.length ? (
        <EmptyState title={t("noMedicineFound")} />
      ) : (
        <ul className="divide-y divide-border">
          {list.data.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
              <span dir="ltr" className={m.isActive ? "" : "text-muted line-through"}>
                <b>{medicineLabel(m)}</b>
                {m.genericName ? <span className="ms-2 text-muted">{m.genericName}</span> : null}
              </span>
              {canEdit ? (
                <span className="flex items-center gap-2">
                  <Switch
                    checked={m.isActive}
                    label={`${t("active")}: ${medicineLabel(m)}`}
                    onChange={(isActive) => save.mutate({ id: m.id, body: { isActive } }, { onError: (e) => toast("error", message(e)) })}
                  />
                  <IconButton label={`${t("editMedicine")}: ${medicineLabel(m)}`} onClick={() => setEditing(m)}>
                    <FaPen aria-hidden="true" />
                  </IconButton>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <MedicineDialog open={editing !== null} medicine={editing === "new" || editing === null ? undefined : editing} onClose={() => setEditing(null)} />
    </Card>
  );
}

export default function MedicalPage() {
  const t = useTranslations("medical");
  const [tab, setTab] = useState<"visits" | "medicines">("visits");
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={t("title")} description={t("intro")} />
      <div className="mb-5">
        <Tabs
          label={t("title")}
          value={tab}
          onChange={setTab}
          tabs={[
            { key: "visits", label: t("tabs.visits") },
            { key: "medicines", label: t("tabs.medicines") },
          ]}
        />
      </div>
      {tab === "visits" ? <VisitQueue /> : <MedicineCatalog />}
    </div>
  );
}
