"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { FaClockRotateLeft } from "react-icons/fa6";
import type { Locale, MedicalRevisionView, TemperatureUnit } from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { useMedicalRevisions } from "@/lib/api/medical";
import { dateTimeLabel, dayLabel, digitsFor } from "@/lib/format";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { ErrorState, LoadingBlock } from "../ui/states";
import { PrescriptionLines } from "./prescription-lines";
import { RecordView } from "./record-view";
import { VitalsLine } from "./vitals";

function Snapshot({ r, unit }: { r: MedicalRevisionView; unit: TemperatureUnit }) {
  const t = useTranslations("medical");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  switch (r.entityType) {
    case "medical_record":
      return <RecordView r={r.snapshot} />;
    case "visit_vitals":
      return <VitalsLine v={r.snapshot} unit={unit} />;
    case "patient_allergy":
      return (
        <p className="text-sm" dir="auto">
          {[r.snapshot.allergen, r.snapshot.reaction].filter(Boolean).join(" — ")}
        </p>
      );
    case "prescription": {
      const p = r.snapshot;
      const texts = [
        ["chiefComplaints", p.chiefComplaints],
        ["provisionalDiagnosis", p.provisionalDiagnosis],
        ["instructions", p.instructions],
        ["safetyReason", p.safetyOverrideReason],
        ["followUp", p.followUpDate ? dayLabel(p.followUpDate, locale, digits) : null],
      ] as const;
      return (
        <div className="space-y-2 text-sm">
          {texts.map(([key, text]) =>
            text ? (
              <p key={key} className="whitespace-pre-wrap">
                <span className="text-muted">{t(key)}:</span> <span dir="auto">{text}</span>
              </p>
            ) : null,
          )}
          <PrescriptionLines p={p} />
        </div>
      );
    }
  }
}

/** Button that opens the earlier versions of one entry, or of everything in the patient's file when no entry is given. */
export function RevisionsButton({ patientId, entityId, unit = "C" }: { patientId: string; entityId?: string; unit?: TemperatureUnit }) {
  const t = useTranslations("medical");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const [open, setOpen] = useState(false);
  const list = useMedicalRevisions(patientId, entityId, open);
  return (
    <>
      <Button size="sm" variant="ghost" icon={<FaClockRotateLeft aria-hidden="true" />} onClick={() => setOpen(true)}>
        {t("changeHistory")}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} size="xl" title={t("changeHistory")} description={t("changeHistoryHelp")} footer={<Button onClick={() => setOpen(false)}>{t("close")}</Button>}>
        {list.isPending ? (
          <LoadingBlock rows={3} />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => list.refetch()} />
        ) : !list.data.length ? (
          <p className="text-sm text-muted">{t("noChanges")}</p>
        ) : (
          <ol className="space-y-3">
            {list.data.map((r) => (
              <li key={r.id} className="glass-subtle rounded-2xl p-4">
                <p className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                  <Badge tone={r.action === "delete" ? "warning" : "neutral"}>{t(`revisionActions.${r.action}`)}</Badge>
                  <b>{t(`revisionTypes.${r.entityType}`)}</b> · {dateTimeLabel(r.changedAt, locale, digits)}
                  {r.changedBy ? ` · ${r.changedBy}` : ""}
                </p>
                <Snapshot r={r} unit={unit} />
              </li>
            ))}
          </ol>
        )}
      </Dialog>
    </>
  );
}
