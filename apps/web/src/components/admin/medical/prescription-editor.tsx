"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { FaArrowDown, FaArrowUp, FaPen, FaPlus, FaPrint, FaTrashCan, FaTriangleExclamation } from "react-icons/fa6";
import {
  DURATION_UNIT,
  FREQUENCY,
  ROUTE,
  findInteractions,
  matchingAllergens,
  type CurrentMedicineView,
  type DurationUnit,
  type Frequency,
  type Locale,
  type MedicineView,
  type PrescriptionView,
  type Route,
} from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import { useMe } from "@/lib/api/auth";
import { useSavePrescription } from "@/lib/api/medical";
import { dateTimeLabel, dayLabel, digitsFor } from "@/lib/format";
import { CalendarPicker } from "@/components/site/calendar-picker";
import { Button, IconButton } from "../ui/button";
import { Card, CardHeader } from "../ui/card";
import { FieldError, Input, Label, Select, Textarea } from "../ui/field";
import { useToast } from "../ui/toast";
import { useFieldErrors } from "../clinic/use-field-errors";
import { MedicinePicker } from "./medicine-picker";
import { PrescriptionLines } from "./prescription-lines";
import { RevisionsButton } from "./revisions-dialog";

interface Line {
  key: number;
  medicine: MedicineView | null;
  frequency: Frequency | "";
  route: Route | "";
  durationValue: string;
  durationUnit: DurationUnit | "";
  quantity: string;
  remarks: string;
}

let lineKey = 0;
const emptyLine = (): Line => ({ key: ++lineKey, medicine: null, frequency: "", route: "ORAL", durationValue: "", durationUnit: "days", quantity: "", remarks: "" });

/** Write or edit a prescription for a visit. Every line needs a catalog medicine, a frequency and a route. */
export function PrescriptionForm({ visitId, allergens, currentMedicines, prescription, onDone }: { visitId: string; allergens: string[]; currentMedicines: CurrentMedicineView[]; prescription?: PrescriptionView; onDone: (p: PrescriptionView) => void }) {
  const t = useTranslations("medical");
  const toast = useToast();
  const save = useSavePrescription();
  const fe = useFieldErrors();
  const [chiefComplaints, setChief] = useState(prescription?.chiefComplaints ?? "");
  const [diagnosis, setDiagnosis] = useState(prescription?.provisionalDiagnosis ?? "");
  const [instructions, setInstructions] = useState(prescription?.instructions ?? "");
  const [followUp, setFollowUp] = useState(prescription?.followUpDate ?? "");
  const [safetyReason, setSafetyReason] = useState(prescription?.safetyOverrideReason ?? "");
  const [lines, setLines] = useState<Line[]>(
    prescription?.items.length
      ? prescription.items.map((i) => ({
          key: ++lineKey,
          medicine: i.medicine,
          frequency: i.frequency,
          route: i.route,
          durationValue: i.durationValue ? String(i.durationValue) : "",
          durationUnit: i.durationUnit ?? "days",
          quantity: i.quantity ? String(i.quantity) : "",
          remarks: i.remarks ?? "",
        }))
      : [emptyLine()],
  );
  const setLine = (k: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...patch } : l)));
  /** The patient's allergies this medicine matches; the server checks the same rule again. */
  const conflicts = (l: Line) => (l.medicine ? matchingAllergens(l.medicine, allergens) : []);
  const others = currentMedicines.filter((m) => m.prescriptionId !== prescription?.id);
  const interactions = (l: Line) =>
    l.medicine ? findInteractions(l.medicine, [...lines.flatMap((x) => (x.key !== l.key && x.medicine ? [x.medicine] : [])), ...others]) : [];
  // The server may know an allergy or prescription that was added after this page was loaded.
  const needsReason = lines.some((l) => conflicts(l).length || interactions(l).length) || !!fe.errors.safetyOverrideReason;
  const move = (i: number, d: -1 | 1) =>
    setLines((ls) => {
      const next = [...ls];
      const [x] = next.splice(i, 1);
      next.splice(i + d, 0, x!);
      return next;
    });

  const submit = async () => {
    fe.clear();
    // Lines left completely empty are dropped; anything partly filled goes to the server to be checked.
    const used = lines.filter((l) => l.medicine || l.frequency || l.remarks.trim() || l.quantity || (l.durationValue && l.durationValue !== ""));
    try {
      const p = await save.mutateAsync({
        id: prescription?.id,
        body: {
          visitId,
          chiefComplaints,
          provisionalDiagnosis: diagnosis,
          instructions,
          followUpDate: followUp || null,
          safetyOverrideReason: needsReason ? safetyReason : null,
          items: used.map((l) => ({
            medicineId: l.medicine?.id ?? "",
            frequency: l.frequency as Frequency,
            route: l.route as Route,
            durationValue: l.durationValue || null,
            durationUnit: l.durationValue ? l.durationUnit || null : null,
            quantity: l.quantity || null,
            remarks: l.remarks,
          })) as never,
        },
      });
      setLines((ls) => ls.filter((l) => used.includes(l)));
      toast("success", t("prescriptionSaved"));
      onDone(p);
    } catch (err) {
      fe.take(err);
    }
  };

  // Server paths are "items.<index>.<field>" over the lines actually sent.
  const sentIndex = (l: Line) => lines.filter((x) => x.medicine || x.frequency || x.remarks.trim() || x.quantity || x.durationValue).indexOf(l);
  const lineError = (l: Line, field: string) => {
    const n = sentIndex(l);
    return n >= 0 ? fe.errors[`items.${n}.${field}`] : undefined;
  };

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <Label htmlFor="rx-chief">{t("chiefComplaints")}</Label>
          <Textarea id="rx-chief" dir="auto" rows={3} maxLength={2000} value={chiefComplaints} onChange={(e) => setChief(e.target.value)} />
          <FieldError>{fe.errors.chiefComplaints}</FieldError>
        </div>
        <div>
          <Label htmlFor="rx-dx">{t("provisionalDiagnosis")}</Label>
          <Textarea id="rx-dx" dir="auto" rows={3} maxLength={2000} value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} />
          <FieldError>{fe.errors.provisionalDiagnosis}</FieldError>
        </div>
      </div>

      <fieldset>
        <legend className="mb-1 text-sm font-semibold">{t("treatmentLines")}</legend>
        <p className="mb-3 text-xs text-muted">{t("treatmentLinesHelp")}</p>
        <ol className="space-y-3">
          {lines.map((l, i) => {
            const id = `rx-${l.key}`;
            return (
              <li key={l.key} className="glass-subtle rounded-2xl p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted">
                    {t("line")} {i + 1}
                  </span>
                  <div className="flex">
                    <IconButton label={t("moveUp")} disabled={i === 0} onClick={() => move(i, -1)}>
                      <FaArrowUp aria-hidden="true" />
                    </IconButton>
                    <IconButton label={t("moveDown")} disabled={i === lines.length - 1} onClick={() => move(i, 1)}>
                      <FaArrowDown aria-hidden="true" />
                    </IconButton>
                    <IconButton label={t("removeLine")} onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : [emptyLine()]))}>
                      <FaTrashCan aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_minmax(9.5rem,1.2fr)_5rem]">
                  <div className="col-span-full">
                    <Label htmlFor={`${id}-med`} required>
                      {t("medicine")}
                    </Label>
                    <MedicinePicker id={`${id}-med`} value={l.medicine} onChange={(m) => setLine(l.key, { medicine: m })} invalid={!!lineError(l, "medicineId")} />
                    <FieldError>{lineError(l, "medicineId")}</FieldError>
                    {conflicts(l).length ? (
                      <p role="alert" className="mt-1.5 flex items-center gap-2 rounded-xl bg-danger-surface px-3 py-2 text-sm font-medium text-danger">
                        <FaTriangleExclamation aria-hidden="true" className="shrink-0" /> {t("allergyConflict", { list: conflicts(l).join("، ") })}
                      </p>
                    ) : null}
                    {interactions(l).map((x) => (
                      <p key={x.with} role="alert" className="mt-1.5 flex items-center gap-2 rounded-xl bg-danger-surface px-3 py-2 text-sm font-medium text-danger">
                        <FaTriangleExclamation aria-hidden="true" className="shrink-0" /> {t("interactionConflict", { medicine: x.with, risk: t(`interactionRisks.${x.risk}`) })}
                      </p>
                    ))}
                  </div>
                  {l.medicine && !l.medicine.genericName ? <p className="col-span-full text-xs text-muted">{t("noGenericName")}</p> : null}
                  <div>
                    <Label htmlFor={`${id}-freq`} required>
                      {t("frequency")}
                    </Label>
                    <Select
                      id={`${id}-freq`}
                      dir="ltr"
                      value={l.frequency}
                      aria-invalid={!!lineError(l, "frequency") || undefined}
                      onChange={(e) => setLine(l.key, { frequency: e.target.value as Frequency })}
                    >
                      <option value="">—</option>
                      {FREQUENCY.map((f) => (
                        <option key={f} value={f}>
                          {f} · {t(`frequencies.${f}`)}
                        </option>
                      ))}
                    </Select>
                    <FieldError>{lineError(l, "frequency")}</FieldError>
                  </div>
                  <div>
                    <Label htmlFor={`${id}-route`} required>
                      {t("route")}
                    </Label>
                    <Select
                      id={`${id}-route`}
                      dir="ltr"
                      value={l.route}
                      aria-invalid={!!lineError(l, "route") || undefined}
                      onChange={(e) => setLine(l.key, { route: e.target.value as Route })}
                    >
                      <option value="">—</option>
                      {ROUTE.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </Select>
                    <FieldError>{lineError(l, "route")}</FieldError>
                  </div>
                  <div>
                    <Label htmlFor={`${id}-dur`}>{t("duration")}</Label>
                    <div className="flex gap-1.5">
                      <Input
                        id={`${id}-dur`}
                        dir="ltr"
                        type="number"
                        min={1}
                        max={365}
                        inputMode="numeric"
                        className="w-16 px-2"
                        value={l.durationValue}
                        aria-invalid={!!lineError(l, "durationValue") || undefined}
                        onChange={(e) => setLine(l.key, { durationValue: e.target.value })}
                      />
                      <Select aria-label={t("durationUnit")} value={l.durationUnit} onChange={(e) => setLine(l.key, { durationUnit: e.target.value as DurationUnit })}>
                        {DURATION_UNIT.map((u) => (
                          <option key={u} value={u}>
                            {t(`durationUnits.${u}`)}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <FieldError>{lineError(l, "durationValue") ?? lineError(l, "durationUnit")}</FieldError>
                  </div>
                  <div>
                    <Label htmlFor={`${id}-qty`}>{t("qty")}</Label>
                    <Input
                      id={`${id}-qty`}
                      dir="ltr"
                      type="number"
                      min={1}
                      inputMode="numeric"
                      className="px-2"
                      value={l.quantity}
                      aria-invalid={!!lineError(l, "quantity") || undefined}
                      onChange={(e) => setLine(l.key, { quantity: e.target.value })}
                    />
                    <FieldError>{lineError(l, "quantity")}</FieldError>
                  </div>
                </div>
                <div className="mt-2">
                  <Input aria-label={t("remarks")} placeholder={t("remarksPlaceholder")} dir="auto" maxLength={200} value={l.remarks} onChange={(e) => setLine(l.key, { remarks: e.target.value })} />
                </div>
              </li>
            );
          })}
        </ol>
        <Button size="sm" variant="ghost" className="mt-2" icon={<FaPlus aria-hidden="true" />} disabled={lines.length >= 30} onClick={() => setLines((ls) => [...ls, emptyLine()])}>
          {t("addLine")}
        </Button>
      </fieldset>

      <div className="grid gap-4 md:grid-cols-[1fr_auto]">
        <div>
          <Label htmlFor="rx-instr">{t("instructions")}</Label>
          <Textarea id="rx-instr" dir="auto" rows={3} maxLength={3000} placeholder={t("instructionsPlaceholder")} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
          <FieldError>{fe.errors.instructions}</FieldError>
        </div>
        <div>
          <Label htmlFor="rx-follow">{t("followUp")}</Label>
          <CalendarPicker id="rx-follow" value={followUp} onChange={setFollowUp} maxDaysAhead={365} invalid={!!fe.errors.followUpDate} />
          {followUp ? (
            <Button size="sm" variant="ghost" className="mt-1" onClick={() => setFollowUp("")}>
              {t("clearDate")}
            </Button>
          ) : null}
          <FieldError>{fe.errors.followUpDate}</FieldError>
        </div>
      </div>

      {needsReason ? (
        <div className="rounded-2xl border border-danger p-4">
          <Label htmlFor="rx-allergy" required>
            {t("safetyReason")}
          </Label>
          <Textarea
            id="rx-allergy"
            dir="auto"
            rows={2}
            maxLength={500}
            value={safetyReason}
            aria-invalid={!!fe.errors.safetyOverrideReason || undefined}
            onChange={(e) => setSafetyReason(e.target.value)}
          />
          <FieldError>{fe.errors.safetyOverrideReason}</FieldError>
        </div>
      ) : null}
      <p className="text-xs text-muted">{t("safetyCheckLimits")}</p>

      {fe.formError ? (
        <p role="alert" className="rounded-xl bg-danger-surface px-4 py-3 text-sm text-danger">
          {fe.formError}
        </p>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" variant="primary" loading={save.isPending}>
          {t("savePrescription")}
        </Button>
      </div>
    </form>
  );
}

/** Prescriptions of one visit: read view with print, or the form when writing/editing. */
export function PrescriptionsCard({ visitId, patientId, allergens, currentMedicines, prescriptions, canCreate, canEdit }: { visitId: string; patientId: string; allergens: string[]; currentMedicines: CurrentMedicineView[]; prescriptions: PrescriptionView[]; canCreate: boolean; canEdit: boolean }) {
  const t = useTranslations("medical");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const [editing, setEditing] = useState<string | "new" | null>(prescriptions.length === 0 && canCreate ? "new" : null);

  return (
    <Card>
      <CardHeader
        title={t("prescription")}
        description={t("prescriptionHelp")}
        actions={
          canCreate && editing === null ? (
            <Button size="sm" icon={<FaPlus aria-hidden="true" />} onClick={() => setEditing("new")}>
              {t("newPrescription")}
            </Button>
          ) : null
        }
      />
      <div className="space-y-4">
        {prescriptions.map((p) =>
          editing === p.id ? (
            <PrescriptionForm key={p.id} visitId={visitId} allergens={allergens} currentMedicines={currentMedicines} prescription={p} onDone={() => setEditing(null)} />
          ) : (
            <article key={p.id} className="glass-subtle rounded-2xl p-4">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                <p className="text-xs text-muted">
                  {dateTimeLabel(p.issuedAt, locale, digits)} · <span dir="ltr">{p.doctor.nameLatin}</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <RevisionsButton patientId={patientId} entityId={p.id} />
                  {canEdit ? (
                    <Button size="sm" variant="ghost" icon={<FaPen aria-hidden="true" />} onClick={() => setEditing(p.id)}>
                      {t("edit")}
                    </Button>
                  ) : null}
                  <Link
                    href={`/admin/print/prescription/${p.id}`}
                    target="_blank"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:brightness-110"
                  >
                    <FaPrint aria-hidden="true" /> {t("print")}
                  </Link>
                </div>
              </div>
              <dl className="mb-3 grid gap-3 text-sm md:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted">{t("chiefComplaints")}</dt>
                  <dd className="whitespace-pre-wrap" dir="auto">
                    {p.chiefComplaints || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">{t("provisionalDiagnosis")}</dt>
                  <dd className="whitespace-pre-wrap" dir="auto">
                    {p.provisionalDiagnosis || "—"}
                  </dd>
                </div>
              </dl>
              <PrescriptionLines p={p} />
              {p.safetyOverrideReason ? (
                <p className="mt-3 whitespace-pre-wrap rounded-xl bg-danger-surface px-3 py-2 text-sm text-danger">
                  <b>{t("safetyReason")}:</b> <span dir="auto">{p.safetyOverrideReason}</span>
                </p>
              ) : null}
              {p.instructions || p.followUpDate ? (
                <dl className="mt-3 grid gap-3 text-sm md:grid-cols-2">
                  {p.instructions ? (
                    <div>
                      <dt className="text-xs text-muted">{t("instructions")}</dt>
                      <dd className="whitespace-pre-wrap" dir="auto">
                        {p.instructions}
                      </dd>
                    </div>
                  ) : null}
                  {p.followUpDate ? (
                    <div>
                      <dt className="text-xs text-muted">{t("followUp")}</dt>
                      <dd>{dayLabel(p.followUpDate, locale, digits)}</dd>
                    </div>
                  ) : null}
                </dl>
              ) : null}
            </article>
          ),
        )}
        {editing === "new" ? <PrescriptionForm visitId={visitId} allergens={allergens} currentMedicines={currentMedicines} onDone={() => setEditing(null)} /> : null}
        {!prescriptions.length && editing !== "new" ? <p className="text-sm text-muted">{t("noPrescriptions")}</p> : null}
      </div>
    </Card>
  );
}
