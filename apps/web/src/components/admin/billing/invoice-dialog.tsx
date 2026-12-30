"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { FaPlus, FaTrashCan } from "react-icons/fa6";
import { addMoney, minorToMoney, moneyToMinor, type InvoiceView, type Locale, type PatientSummary } from "@arya-hms/shared";
import { useCreateInvoice, useServices } from "@/lib/api/billing";
import { usePatientVisits } from "@/lib/api/clinic";
import { useMe } from "@/lib/api/auth";
import { dateTimeLabel, digitsFor } from "@/lib/format";
import { Button, IconButton } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { FieldError, Input, Label, Select, Textarea } from "../ui/field";
import { useToast } from "../ui/toast";
import { PatientPicker } from "../clinic/patient-picker";
import { useFieldErrors } from "../clinic/use-field-errors";
import { Money, MoneyInput, parseMoney } from "./money";

interface Line {
  key: number;
  serviceId: string;
  description: string;
  quantity: string;
  unitPrice: string;
}
let k = 0;

function VisitSelect({ patientId, value, onChange }: { patientId: string; value: string; onChange: (v: string) => void }) {
  const t = useTranslations("billing");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const visits = usePatientVisits(patientId);
  return (
    <div>
      <Label htmlFor="inv-visit">{t("visit")}</Label>
      <Select id="inv-visit" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t("noVisit")}</option>
        {(visits.data ?? []).slice(0, 15).map((v) => (
          <option key={v.id} value={v.id}>
            {v.visitNo} · {dateTimeLabel(v.registeredAt, locale, digits)}
          </option>
        ))}
      </Select>
    </div>
  );
}

function Body({ patient: initialPatient, onClose, onCreated }: { patient?: PatientSummary | null; onClose: () => void; onCreated?: (inv: InvoiceView) => void }) {
  const t = useTranslations("billing");
  const toast = useToast();
  const services = useServices();
  const create = useCreateInvoice();
  const fe = useFieldErrors();
  const [patient, setPatient] = useState<PatientSummary | null>(initialPatient ?? null);
  const [visitId, setVisitId] = useState("");
  const [lines, setLines] = useState<Line[]>([{ key: ++k, serviceId: "", description: "", quantity: "1", unitPrice: "" }]);
  const [discount, setDiscount] = useState("");
  const [notes, setNotes] = useState("");
  const set = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const lineAmount = (l: Line) => {
    const p = parseMoney(l.unitPrice);
    const q = Number(l.quantity);
    return p && Number.isInteger(q) && q > 0 ? minorToMoney(moneyToMinor(p) * BigInt(q)) : "0.00";
  };
  const subtotal = addMoney("0.00", ...lines.map(lineAmount));
  const disc = parseMoney(discount) ?? "0.00";
  const total = minorToMoney(moneyToMinor(subtotal) - moneyToMinor(disc));

  const submit = async () => {
    fe.clear();
    try {
      const inv = await create.mutateAsync({
        patientId: patient?.id ?? "",
        visitId: visitId || null,
        discount: discount || "0",
        notes,
        items: lines.map((l) => ({ serviceId: l.serviceId || null, description: l.description, quantity: l.quantity as unknown as number, unitPrice: l.unitPrice })),
      });
      toast("success", t("invoiceCreated", { no: inv.invoiceNo }));
      onCreated?.(inv);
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
      title={t("newInvoice")}
      description={t("newInvoiceHelp")}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button variant="primary" onClick={submit} loading={create.isPending} disabled={!patient}>
            {t("issueInvoice")}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {initialPatient ? null : <PatientPicker value={patient} onChange={setPatient} error={fe.errors.patientId} />}
        {patient ? <VisitSelect patientId={patient.id} value={visitId} onChange={setVisitId} /> : null}
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">{t("lines")}</legend>
          <ul className="space-y-2">
            {lines.map((l, i) => (
              <li key={l.key} className="glass-subtle grid gap-2 rounded-2xl p-3 sm:grid-cols-[minmax(10rem,1fr)_minmax(10rem,1.3fr)_4.5rem_7rem_auto] sm:items-start">
                <div>
                  <Label htmlFor={`il-${l.key}-svc`} className="sm:sr-only">
                    {t("service")}
                  </Label>
                  <Select
                    id={`il-${l.key}-svc`}
                    value={l.serviceId}
                    onChange={(e) => {
                      const svc = services.data?.find((s) => s.id === e.target.value);
                      set(l.key, svc ? { serviceId: svc.id, description: svc.name, unitPrice: svc.price } : { serviceId: "" });
                    }}
                  >
                    <option value="">{t("otherService")}</option>
                    {(services.data ?? []).map((s) => (
                      <option key={s.id} value={s.id} dir="ltr">
                        {s.code} · {s.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor={`il-${l.key}-desc`} className="sm:sr-only">
                    {t("description")}
                  </Label>
                  <Input
                    id={`il-${l.key}-desc`}
                    dir="ltr"
                    maxLength={200}
                    placeholder={t("descriptionPlaceholder")}
                    value={l.description}
                    aria-invalid={!!fe.errors[`items.${i}.description`] || undefined}
                    onChange={(e) => set(l.key, { description: e.target.value })}
                  />
                  <FieldError>{fe.errors[`items.${i}.description`]}</FieldError>
                </div>
                <div>
                  <Label htmlFor={`il-${l.key}-qty`} className="sm:sr-only">
                    {t("qty")}
                  </Label>
                  <Input id={`il-${l.key}-qty`} type="number" min={1} max={1000} dir="ltr" value={l.quantity} onChange={(e) => set(l.key, { quantity: e.target.value })} />
                  <FieldError>{fe.errors[`items.${i}.quantity`]}</FieldError>
                </div>
                <div>
                  <Label htmlFor={`il-${l.key}-price`} className="sm:sr-only">
                    {t("unitPrice")}
                  </Label>
                  <MoneyInput
                    id={`il-${l.key}-price`}
                    placeholder="0.00"
                    value={l.unitPrice}
                    aria-invalid={!!fe.errors[`items.${i}.unitPrice`] || undefined}
                    onChange={(e) => set(l.key, { unitPrice: e.target.value })}
                  />
                  <FieldError>{fe.errors[`items.${i}.unitPrice`]}</FieldError>
                </div>
                <IconButton label={t("removeLine")} className="mt-1" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : ls))} disabled={lines.length === 1}>
                  <FaTrashCan aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
          <Button size="sm" variant="ghost" className="mt-2" icon={<FaPlus aria-hidden="true" />} disabled={lines.length >= 30} onClick={() => setLines((ls) => [...ls, { key: ++k, serviceId: "", description: "", quantity: "1", unitPrice: "" }])}>
            {t("addLine")}
          </Button>
          <FieldError>{fe.errors.items}</FieldError>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
          <div>
            <Label htmlFor="inv-notes">{t("notes")}</Label>
            <Textarea id="inv-notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <dl className="glass-subtle space-y-2 rounded-2xl p-4 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">{t("subtotal")}</dt>
              <dd>
                <Money value={subtotal} />
              </dd>
            </div>
            <div>
              <div className="flex items-center justify-between gap-3">
                <dt>
                  <Label htmlFor="inv-discount" className="mb-0 text-muted">
                    {t("discount")}
                  </Label>
                </dt>
                <dd className="w-28">
                  <MoneyInput id="inv-discount" placeholder="0.00" value={discount} onChange={(e) => setDiscount(e.target.value)} aria-invalid={!!fe.errors.discount || undefined} className="h-9" />
                </dd>
              </div>
              <FieldError>{fe.errors.discount}</FieldError>
            </div>
            <div className="flex justify-between gap-3 border-t border-border pt-2 text-base">
              <dt className="font-semibold">{t("total")}</dt>
              <dd>
                <Money value={total.startsWith("-") ? "0" : total} strong />
              </dd>
            </div>
          </dl>
        </div>
        {fe.formError ? (
          <p role="alert" className="rounded-xl bg-danger-surface px-4 py-3 text-sm text-danger">
            {fe.formError}
          </p>
        ) : null}
        <p className="text-xs text-muted">{t("englishBillNote")}</p>
      </div>
    </Dialog>
  );
}

export function NewInvoiceDialog({ open, ...rest }: { open: boolean; patient?: PatientSummary | null; onClose: () => void; onCreated?: (inv: InvoiceView) => void }) {
  return open ? <Body {...rest} /> : null;
}
