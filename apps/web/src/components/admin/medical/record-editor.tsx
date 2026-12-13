"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { FaPen, FaPlus, FaTrashCan } from "react-icons/fa6";
import type { Locale, MedicalRecordView } from "@dockter/shared";
import { useMe } from "@/lib/api/auth";
import { useDeleteRecord, useSaveRecord } from "@/lib/api/medical";
import { useRuntimeMessage } from "@/lib/use-message";
import { dateTimeLabel, digitsFor } from "@/lib/format";
import { Badge } from "../ui/badge";
import { Button, IconButton } from "../ui/button";
import { Card, CardHeader } from "../ui/card";
import { Dialog } from "../ui/dialog";
import { FieldError, Input, Label, Switch, Textarea } from "../ui/field";
import { useToast } from "../ui/toast";
import { useFieldErrors } from "../clinic/use-field-errors";

/** Read-only view of a clinical record. */
export function RecordView({ r }: { r: MedicalRecordView }) {
  const t = useTranslations("medical");
  return (
    <div className="space-y-3 text-sm">
      {r.summary ? <p className="whitespace-pre-wrap" dir="auto">{r.summary}</p> : null}
      {r.diagnoses.length ? (
        <div>
          <h4 className="mb-1 text-xs font-semibold text-muted">{t("diagnoses")}</h4>
          <ul className="space-y-1">
            {r.diagnoses.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-2">
                <span dir="auto">{d.description}</span>
                {d.icdCode ? (
                  <span dir="ltr" className="font-mono text-xs text-muted">
                    {d.icdCode}
                  </span>
                ) : null}
                <Badge tone={d.isProvisional ? "warning" : "success"}>{d.isProvisional ? t("provisional") : t("confirmed")}</Badge>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {r.treatments.length ? (
        <div>
          <h4 className="mb-1 text-xs font-semibold text-muted">{t("treatments")}</h4>
          <ul className="space-y-1">
            {r.treatments.map((x) => (
              <li key={x.id} dir="auto">
                <b>{x.kind}</b>
                {x.notes ? <span className="text-muted"> — {x.notes}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

interface Draft {
  summary: string;
  diagnoses: { description: string; icdCode: string; isProvisional: boolean }[];
  treatments: { kind: string; notes: string }[];
}

function RecordDialog({ patientId, visitId, record, onClose }: { patientId: string; visitId: string | null; record?: MedicalRecordView; onClose: () => void }) {
  const t = useTranslations("medical");
  const toast = useToast();
  const save = useSaveRecord();
  const fe = useFieldErrors();
  const [d, setD] = useState<Draft>({
    summary: record?.summary ?? "",
    diagnoses: record?.diagnoses.map((x) => ({ description: x.description, icdCode: x.icdCode ?? "", isProvisional: x.isProvisional })) ?? [{ description: "", icdCode: "", isProvisional: true }],
    treatments: record?.treatments.map((x) => ({ kind: x.kind, notes: x.notes ?? "" })) ?? [],
  });

  const submit = async () => {
    fe.clear();
    try {
      await save.mutateAsync({
        id: record?.id,
        body: {
          patientId,
          visitId,
          summary: d.summary,
          diagnoses: d.diagnoses.filter((x) => x.description.trim() || x.icdCode.trim()),
          treatments: d.treatments.filter((x) => x.kind.trim() || x.notes.trim()).map((x) => ({ ...x, performedAt: null })),
        },
      });
      toast("success", t("recordSaved"));
      onClose();
    } catch (err) {
      fe.take(err);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="xl"
      title={record ? t("editRecord") : t("addRecord")}
      description={t("recordHelp")}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button variant="primary" onClick={submit} loading={save.isPending}>
            {t("save")}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div>
          <Label htmlFor="rec-summary">{t("clinicalSummary")}</Label>
          <Textarea id="rec-summary" data-autofocus dir="auto" rows={4} maxLength={5000} value={d.summary} onChange={(e) => setD((x) => ({ ...x, summary: e.target.value }))} />
          <FieldError>{fe.errors.summary}</FieldError>
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">{t("diagnoses")}</legend>
          <ul className="space-y-2">
            {d.diagnoses.map((x, i) => (
              <li key={i} className="glass-subtle grid gap-2 rounded-2xl p-3 sm:grid-cols-[1fr_8rem_auto_auto] sm:items-start">
                <div>
                  <Input
                    aria-label={t("diagnosis")}
                    placeholder={t("diagnosis")}
                    dir="auto"
                    maxLength={1000}
                    value={x.description}
                    aria-invalid={!!fe.errors[`diagnoses.${i}.description`] || undefined}
                    onChange={(e) => setD((s) => ({ ...s, diagnoses: s.diagnoses.map((y, j) => (j === i ? { ...y, description: e.target.value } : y)) }))}
                  />
                  <FieldError>{fe.errors[`diagnoses.${i}.description`]}</FieldError>
                </div>
                <div>
                  <Input
                    aria-label={t("icdCode")}
                    placeholder={t("icdCode")}
                    dir="ltr"
                    maxLength={8}
                    value={x.icdCode}
                    aria-invalid={!!fe.errors[`diagnoses.${i}.icdCode`] || undefined}
                    onChange={(e) => setD((s) => ({ ...s, diagnoses: s.diagnoses.map((y, j) => (j === i ? { ...y, icdCode: e.target.value } : y)) }))}
                  />
                  <FieldError>{fe.errors[`diagnoses.${i}.icdCode`]}</FieldError>
                </div>
                <label className="flex h-11 items-center gap-2 text-sm">
                  <Switch
                    checked={x.isProvisional}
                    label={t("provisional")}
                    onChange={(v) => setD((s) => ({ ...s, diagnoses: s.diagnoses.map((y, j) => (j === i ? { ...y, isProvisional: v } : y)) }))}
                  />
                  {t("provisional")}
                </label>
                <IconButton label={t("remove")} onClick={() => setD((s) => ({ ...s, diagnoses: s.diagnoses.filter((_, j) => j !== i) }))} className="mt-1">
                  <FaTrashCan aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
          <Button size="sm" variant="ghost" className="mt-2" icon={<FaPlus aria-hidden="true" />} onClick={() => setD((s) => ({ ...s, diagnoses: [...s.diagnoses, { description: "", icdCode: "", isProvisional: true }] }))}>
            {t("addDiagnosis")}
          </Button>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">{t("treatments")}</legend>
          <ul className="space-y-2">
            {d.treatments.map((x, i) => (
              <li key={i} className="glass-subtle grid gap-2 rounded-2xl p-3 sm:grid-cols-[14rem_1fr_auto] sm:items-start">
                <div>
                  <Input
                    aria-label={t("treatment")}
                    placeholder={t("treatmentPlaceholder")}
                    dir="auto"
                    maxLength={120}
                    value={x.kind}
                    aria-invalid={!!fe.errors[`treatments.${i}.kind`] || undefined}
                    onChange={(e) => setD((s) => ({ ...s, treatments: s.treatments.map((y, j) => (j === i ? { ...y, kind: e.target.value } : y)) }))}
                  />
                  <FieldError>{fe.errors[`treatments.${i}.kind`]}</FieldError>
                </div>
                <Input
                  aria-label={t("treatmentNotes")}
                  placeholder={t("treatmentNotes")}
                  dir="auto"
                  maxLength={2000}
                  value={x.notes}
                  onChange={(e) => setD((s) => ({ ...s, treatments: s.treatments.map((y, j) => (j === i ? { ...y, notes: e.target.value } : y)) }))}
                />
                <IconButton label={t("remove")} onClick={() => setD((s) => ({ ...s, treatments: s.treatments.filter((_, j) => j !== i) }))} className="mt-1">
                  <FaTrashCan aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
          <Button size="sm" variant="ghost" className="mt-2" icon={<FaPlus aria-hidden="true" />} onClick={() => setD((s) => ({ ...s, treatments: [...s.treatments, { kind: "", notes: "" }] }))}>
            {t("addTreatment")}
          </Button>
        </fieldset>
        {fe.formError ? (
          <p role="alert" className="text-sm text-danger">
            {fe.formError}
          </p>
        ) : null}
        <p className="text-xs text-muted">{t("encryptedNote")}</p>
      </div>
    </Dialog>
  );
}

/** Clinical records of one visit (or of the patient, when visitId is null), with add/edit/delete. */
export function RecordsCard({
  patientId,
  visitId,
  records,
  canCreate,
  canEdit,
  canDelete,
}: {
  patientId: string;
  visitId: string | null;
  records: MedicalRecordView[];
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const t = useTranslations("medical");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const toast = useToast();
  const message = useRuntimeMessage();
  const remove = useDeleteRecord();
  const [editing, setEditing] = useState<MedicalRecordView | "new" | null>(null);
  const [deleting, setDeleting] = useState<MedicalRecordView | null>(null);

  return (
    <Card>
      <CardHeader
        title={t("clinicalRecord")}
        description={t("clinicalRecordHelp")}
        actions={
          canCreate ? (
            <Button size="sm" icon={<FaPlus aria-hidden="true" />} onClick={() => setEditing("new")}>
              {t("addRecord")}
            </Button>
          ) : null
        }
      />
      {!records.length ? (
        <p className="text-sm text-muted">{t("noRecords")}</p>
      ) : (
        <ul className="space-y-3">
          {records.map((r) => (
            <li key={r.id} className="glass-subtle rounded-2xl p-4">
              <div className="mb-2 flex items-start justify-between gap-2">
                <p className="text-xs text-muted">
                  {dateTimeLabel(r.recordedAt, locale, digits)} · <span dir="ltr">{r.doctor.nameLatin}</span>
                </p>
                <div className="flex">
                  {canEdit ? (
                    <IconButton label={t("editRecord")} onClick={() => setEditing(r)}>
                      <FaPen aria-hidden="true" />
                    </IconButton>
                  ) : null}
                  {canDelete ? (
                    <IconButton label={t("deleteRecord")} onClick={() => setDeleting(r)}>
                      <FaTrashCan aria-hidden="true" />
                    </IconButton>
                  ) : null}
                </div>
              </div>
              <RecordView r={r} />
            </li>
          ))}
        </ul>
      )}
      {editing ? <RecordDialog patientId={patientId} visitId={visitId} record={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} /> : null}
      <Dialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={t("deleteRecordTitle")}
        description={t("deleteRecordHelp")}
        footer={
          <>
            <Button onClick={() => setDeleting(null)}>{t("cancel")}</Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() =>
                deleting &&
                remove.mutate(deleting.id, {
                  onSuccess: () => {
                    toast("success", t("recordDeleted"));
                    setDeleting(null);
                  },
                  onError: (e) => toast("error", message(e)),
                })
              }
            >
              {t("delete")}
            </Button>
          </>
        }
      >
        {null}
      </Dialog>
    </Card>
  );
}
