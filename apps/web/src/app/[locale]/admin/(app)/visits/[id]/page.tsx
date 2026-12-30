"use client";

import { useLocale, useTranslations } from "next-intl";
import { use, useState } from "react";
import { FaTriangleExclamation } from "react-icons/fa6";
import { PERMISSIONS, formatDigits, type Locale } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import { useMe } from "@/lib/api/auth";
import { useUpdateVisit, useVisit } from "@/lib/api/medical";
import { useRuntimeMessage } from "@/lib/use-message";
import { dateTimeLabel, digitsFor, doctorName, patientName } from "@/lib/format";
import { PrescriptionsCard } from "@/components/admin/medical/prescription-editor";
import { RecordsCard } from "@/components/admin/medical/record-editor";
import { VitalsCard } from "@/components/admin/medical/vitals";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card } from "@/components/admin/ui/card";
import { Input, Label } from "@/components/admin/ui/field";
import { ErrorState, LoadingBlock } from "@/components/admin/ui/states";
import { useToast } from "@/components/admin/ui/toast";

function ReferredBy({ visitId, value, canEdit }: { visitId: string; value: string | null; canEdit: boolean }) {
  const t = useTranslations("medical");
  const toast = useToast();
  const message = useRuntimeMessage();
  const update = useUpdateVisit(visitId);
  const [text, setText] = useState(value ?? "");
  const dirty = text.trim() !== (value ?? "");
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        update.mutate(
          { referringDoctorName: text.trim() || null },
          { onSuccess: () => toast("success", t("saved")), onError: (err) => toast("error", message(err)) },
        );
      }}
    >
      <div className="min-w-0 flex-1">
        <Label htmlFor="v-ref">{t("referredBy")}</Label>
        <Input id="v-ref" dir="ltr" maxLength={120} disabled={!canEdit} value={text} onChange={(e) => setText(e.target.value)} placeholder="Dr. …" />
      </div>
      {canEdit && dirty ? (
        <Button type="submit" size="sm" loading={update.isPending} className="mb-1">
          {t("save")}
        </Button>
      ) : null}
    </form>
  );
}

export default function VisitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations("medical");
  const tp = useTranslations("patients");
  const locale = useLocale() as Locale;
  const me = useMe();
  const digits = digitsFor(me.data, locale);
  const perms = me.data?.permissions ?? [];
  const visit = useVisit(id);

  if (visit.isPending) return <LoadingBlock rows={6} />;
  if (visit.isError) return <ErrorState error={visit.error} onRetry={() => visit.refetch()} />;
  const v = visit.data;
  // Another doctor's visit of a shared patient is read-only for a doctor limited to own patients.
  const canCreate = v.canWrite && perms.includes(PERMISSIONS.MEDICAL_CREATE);
  const canEdit = v.canWrite && perms.includes(PERMISSIONS.MEDICAL_UPDATE);
  const canDelete = v.canWrite && perms.includes(PERMISSIONS.MEDICAL_DELETE);
  const p = v.patient;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <nav aria-label={tp("breadcrumb")} className="text-sm text-muted">
        <Link href="/admin/medical" className="hover:text-foreground">
          {t("title")}
        </Link>{" "}
        / <span dir="ltr">{v.visitNo}</span>
      </nav>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold">
              <Link href={`/admin/patients/${p.id}`} className="hover:text-primary">
                {patientName(p, locale)}
              </Link>
            </h1>
            <p className="mt-1 text-sm text-muted">
              <span dir="ltr" className="font-mono">
                {p.patientCode}
              </span>{" "}
              · {p.ageYears != null ? `${p.ageIsEstimated ? "~" : ""}${formatDigits(p.ageYears, digits)} ${tp("years")}` : "—"} ·{" "}
              {tp(`sexes.${p.sex}` as "sexes.male")}
            </p>
            {v.allergies.length ? (
              <p role="note" className="mt-2 inline-flex items-center gap-2 rounded-full bg-danger-surface px-3 py-1 text-sm font-medium text-danger">
                <FaTriangleExclamation aria-hidden="true" /> {tp("allergyAlert", { list: v.allergies.map((a) => a.allergen).join("، ") })}
              </p>
            ) : null}
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
            <div>
              <dt className="text-xs text-muted">{t("visitNo")}</dt>
              <dd dir="ltr" className="text-start font-mono font-semibold">
                {v.visitNo}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{t("registered")}</dt>
              <dd>{dateTimeLabel(v.registeredAt, locale, digits)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{t("consultant")}</dt>
              <dd dir="ltr" className="text-start">
                {v.consultant.nameLatin}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{t("visitStatus")}</dt>
              <dd>
                <Badge tone={v.status === "open" ? "info" : "neutral"}>{tp(`visitStatus.${v.status}`)}</Badge>
              </dd>
            </div>
          </dl>
        </div>
        <div className="mt-4 max-w-md">
          <ReferredBy key={v.referringDoctorName ?? ""} visitId={v.id} value={v.referringDoctorName} canEdit={canEdit} />
        </div>
      </Card>

      {!v.canWrite ? (
        <p role="note" className="rounded-2xl bg-primary/15 px-4 py-3 text-sm text-primary">
          {t("readOnlyVisit", { doctor: doctorName(v.consultant, locale) })}
        </p>
      ) : null}

      <VitalsCard key={`vitals-${v.vitals?.recordedAt ?? "none"}`} visitId={v.id} vitals={v.vitals} unit={v.temperatureUnit} canEdit={canEdit} />
      <PrescriptionsCard visitId={v.id} patientId={p.id} allergens={v.allergies.map((a) => a.allergen)} currentMedicines={v.currentMedicines} prescriptions={v.prescriptions} canCreate={canCreate} canEdit={canEdit} />
      <RecordsCard patientId={p.id} visitId={v.id} records={v.records} canCreate={canCreate} canEdit={canEdit} canDelete={canDelete} />
    </div>
  );
}
