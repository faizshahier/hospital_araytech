"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { FaPlus, FaTrashCan } from "react-icons/fa6";
import { fromCelsius, type TemperatureUnit, type VitalsView } from "@arya-hms/shared";
import { useSaveVitals } from "@/lib/api/medical";
import { Button, IconButton } from "../ui/button";
import { Card, CardHeader } from "../ui/card";
import { FieldError, Input, Label } from "../ui/field";
import { useToast } from "../ui/toast";
import { useFieldErrors } from "../clinic/use-field-errors";

/** Vital signs as short English clinical labels (the same on screen and on the printed prescription). */
export function vitalsParts(v: VitalsView, unit: TemperatureUnit): { label: string; value: string }[] {
  const parts: { label: string; value: string }[] = [];
  if (v.bpSystolic != null && v.bpDiastolic != null) parts.push({ label: "BP", value: `${v.bpSystolic}/${v.bpDiastolic} mmHg` });
  if (v.pulse != null) parts.push({ label: "Pulse", value: `${v.pulse}/min` });
  if (v.temperatureC != null) parts.push({ label: "Temp", value: `${fromCelsius(v.temperatureC, unit).toFixed(1)}°${unit}` });
  if (v.spo2 != null) parts.push({ label: "SpO2", value: `${v.spo2}%` });
  if (v.weightKg != null) parts.push({ label: "Weight", value: `${v.weightKg} kg` });
  return parts;
}

export function VitalsLine({ v, unit }: { v: VitalsView; unit: TemperatureUnit }) {
  const parts = vitalsParts(v, unit);
  if (!parts.length && !v.examFindings.length) return null;
  return (
    <p dir="ltr" className="flex flex-wrap gap-x-4 gap-y-1 text-start text-sm">
      {parts.map((p) => (
        <span key={p.label}>
          <span className="text-muted">{p.label}</span> <b>{p.value}</b>
        </span>
      ))}
      {v.examFindings.map((f, i) => (
        <span key={i}>
          <span className="text-muted">{f.system}:</span> {f.finding}
        </span>
      ))}
    </p>
  );
}

const SYSTEMS = ["Chest", "CVS", "CNS", "Abdomen", "Spine"];
const str = (n: number | null | undefined) => (n == null ? "" : String(n));

export function VitalsCard({ visitId, vitals, unit, canEdit }: { visitId: string; vitals: VitalsView | null; unit: TemperatureUnit; canEdit: boolean }) {
  const t = useTranslations("medical");
  const toast = useToast();
  const save = useSaveVitals(visitId);
  const fe = useFieldErrors();
  const [v, setV] = useState({
    bpSystolic: str(vitals?.bpSystolic),
    bpDiastolic: str(vitals?.bpDiastolic),
    pulse: str(vitals?.pulse),
    temperature: vitals?.temperatureC != null ? String(fromCelsius(vitals.temperatureC, unit)) : "",
    spo2: str(vitals?.spo2),
    weightKg: str(vitals?.weightKg),
  });
  const [findings, setFindings] = useState(vitals?.examFindings.length ? vitals.examFindings : [{ system: "Chest", finding: "" }, { system: "CVS", finding: "" }]);
  const set = (patch: Partial<typeof v>) => setV((x) => ({ ...x, ...patch }));

  const field = (key: keyof typeof v, label: string, suffix: string, opts: { step?: string; max?: number } = {}) => (
    <div>
      <Label htmlFor={`vt-${key}`}>{label}</Label>
      <div className="relative">
        <Input
          id={`vt-${key}`}
          dir="ltr"
          inputMode="decimal"
          type="number"
          step={opts.step ?? "1"}
          disabled={!canEdit}
          value={v[key]}
          onChange={(e) => set({ [key]: e.target.value })}
          aria-invalid={!!fe.errors[key] || undefined}
          className="pe-14"
        />
        <span aria-hidden="true" className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted" dir="ltr">
          {suffix}
        </span>
      </div>
      <FieldError>{fe.errors[key]}</FieldError>
    </div>
  );

  const submit = async () => {
    fe.clear();
    try {
      await save.mutateAsync({ ...v, temperatureUnit: unit, examFindings: findings.filter((f) => f.system.trim() && f.finding.trim()) });
      toast("success", t("vitalsSaved"));
    } catch (err) {
      fe.take(err);
    }
  };

  return (
    <Card>
      <CardHeader title={t("vitals")} description={t("vitalsHelp")} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-6" disabled={!canEdit}>
          <legend className="sr-only">{t("vitals")}</legend>
          {field("bpSystolic", t("bpSystolic"), "mmHg")}
          {field("bpDiastolic", t("bpDiastolic"), "mmHg")}
          {field("pulse", t("pulse"), "/min")}
          {field("temperature", t("temperature"), `°${unit}`, { step: "0.1" })}
          {field("spo2", "SpO2", "%")}
          {field("weightKg", t("weight"), "kg", { step: "0.1" })}
        </fieldset>
        <h3 className="mt-5 mb-2 text-sm font-semibold">{t("examFindings")}</h3>
        <ul className="space-y-2">
          {findings.map((f, i) => (
            <li key={i} className="grid grid-cols-[8rem_1fr_auto] gap-2">
              <Input
                aria-label={t("system")}
                dir="ltr"
                list="exam-systems"
                disabled={!canEdit}
                value={f.system}
                maxLength={40}
                onChange={(e) => setFindings((fs) => fs.map((x, j) => (j === i ? { ...x, system: e.target.value } : x)))}
              />
              <Input
                aria-label={`${t("finding")}: ${f.system}`}
                dir="auto"
                disabled={!canEdit}
                value={f.finding}
                maxLength={300}
                onChange={(e) => setFindings((fs) => fs.map((x, j) => (j === i ? { ...x, finding: e.target.value } : x)))}
              />
              {canEdit ? (
                <IconButton label={`${t("remove")}: ${f.system}`} onClick={() => setFindings((fs) => fs.filter((_, j) => j !== i))}>
                  <FaTrashCan aria-hidden="true" />
                </IconButton>
              ) : (
                <span />
              )}
            </li>
          ))}
        </ul>
        <datalist id="exam-systems">
          {SYSTEMS.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        {canEdit ? (
          <div className="mt-4 flex flex-wrap justify-between gap-2">
            <Button size="sm" variant="ghost" icon={<FaPlus aria-hidden="true" />} onClick={() => setFindings((fs) => [...fs, { system: "", finding: "" }])} disabled={findings.length >= 12}>
              {t("addFinding")}
            </Button>
            <Button type="submit" variant="primary" loading={save.isPending}>
              {t("saveVitals")}
            </Button>
          </div>
        ) : null}
        {fe.formError ? (
          <p role="alert" className="mt-3 text-sm text-danger">
            {fe.formError}
          </p>
        ) : null}
      </form>
    </Card>
  );
}
