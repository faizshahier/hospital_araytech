"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { FaCheck, FaPrint } from "react-icons/fa6";
import { addMoney, moneyToMinor, type BillingPatientRef, type InvoiceView, type Locale, type PatientSummary, type PaymentView } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import { usePatientBilling, usePaymentMethods, useReceivePayment } from "@/lib/api/billing";
import { patientName } from "@/lib/format";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { FieldError, Input, Label, Select } from "../ui/field";
import { LoadingBlock } from "../ui/states";
import { PatientPicker } from "../clinic/patient-picker";
import { useFieldErrors } from "../clinic/use-field-errors";
import { Money, MoneyInput, parseMoney } from "./money";

type Ref = BillingPatientRef | PatientSummary;

function Allocation({
  open,
  credit,
  selected,
  setSelected,
}: {
  open: InvoiceView[];
  credit: string;
  selected: Record<string, string>;
  setSelected: (s: Record<string, string>) => void;
}) {
  const t = useTranslations("billing");
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-semibold">{t("payInvoices")}</legend>
      {moneyToMinor(credit) > 0n ? <p className="mb-2 text-xs text-muted">{t("patientHasCredit", { amount: credit })}</p> : null}
      {!open.length ? (
        <p className="text-sm text-muted">{t("noOpenInvoices")}</p>
      ) : (
        <ul className="space-y-2">
          {open.map((inv) => {
            const on = inv.id in selected;
            return (
              <li key={inv.id} className="glass-subtle flex flex-wrap items-center justify-between gap-3 rounded-2xl px-3 py-2 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--primary)]"
                    checked={on}
                    onChange={(e) => {
                      const next = { ...selected };
                      if (e.target.checked) next[inv.id] = inv.balanceDue;
                      else delete next[inv.id];
                      setSelected(next);
                    }}
                  />
                  <span dir="ltr" className="font-mono">
                    {inv.invoiceNo}
                  </span>
                  <span className="text-muted">
                    · {t("due")} <Money value={inv.balanceDue} />
                  </span>
                </label>
                {on ? (
                  <MoneyInput
                    aria-label={`${t("applyAmount")} ${inv.invoiceNo}`}
                    className="h-9 w-28"
                    value={selected[inv.id]}
                    onChange={(e) => setSelected({ ...selected, [inv.id]: e.target.value })}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}

function Body({ patient: given, invoiceId, onClose }: { patient?: Ref | null; invoiceId?: string; onClose: () => void }) {
  const t = useTranslations("billing");
  const locale = useLocale() as Locale;
  const methods = usePaymentMethods();
  const receive = useReceivePayment();
  const fe = useFieldErrors();
  const [patient, setPatient] = useState<Ref | null>(given ?? null);
  const [picked, setSelected] = useState<Record<string, string> | null>(null);
  const billing = usePatientBilling(patient?.id ?? "", !!patient);
  const open = (billing.data?.invoices ?? []).filter((i) => i.status === "issued" || i.status === "partially_paid");
  // Until the user changes it: pay the chosen invoice, or every unpaid invoice in full.
  const selected = picked ?? Object.fromEntries(open.filter((i) => !invoiceId || i.id === invoiceId).map((i) => [i.id, i.balanceDue]));
  const [amountText, setAmountText] = useState<string | null>(null);
  const [methodId, setMethodId] = useState("");
  const [reference, setReference] = useState("");
  const [done, setDone] = useState<PaymentView | null>(null);

  const allocTotal = addMoney("0.00", ...Object.values(selected).map((v) => parseMoney(v) ?? "0.00"));
  const amount = amountText ?? (allocTotal === "0.00" ? "" : allocTotal);
  const method = methodId || methods.data?.[0]?.id || "";

  const submit = async () => {
    fe.clear();
    try {
      const p = await receive.mutateAsync({
        patientId: patient?.id ?? "",
        paymentMethodId: method,
        amount,
        reference,
        notes: null,
        allocations: Object.entries(selected)
          .filter(([, v]) => parseMoney(v) && parseMoney(v) !== "0.00")
          .map(([id, v]) => ({ invoiceId: id, amount: v })),
      });
      setDone(p);
    } catch (err) {
      fe.take(err);
    }
  };

  if (done) {
    return (
      <Dialog
        open
        onClose={onClose}
        title={t("paymentReceived")}
        footer={
          <>
            <Button onClick={onClose}>{t("done")}</Button>
            <Link
              href={`/admin/print/receipt/${done.id}`}
              target="_blank"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground hover:brightness-110"
            >
              <FaPrint aria-hidden="true" /> {t("printReceipt")}
            </Link>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-success/15 text-success">
            <FaCheck aria-hidden="true" />
          </span>
          <div className="text-sm">
            <p>
              <Money value={done.amount} strong /> · <span dir="ltr" className="font-mono">{done.receiptNo}</span>
            </p>
            <p className="mt-1 text-muted">{patientName(done.patient, locale)}</p>
            {moneyToMinor(done.credit) > 0n ? <p className="mt-2">{t("leftAsCredit", { amount: done.credit })}</p> : null}
          </div>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t("receivePayment")}
      description={patient ? `${patientName(patient, locale)} · ${patient.patientCode}` : t("receivePaymentHelp")}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button variant="primary" onClick={submit} loading={receive.isPending} disabled={!patient || !amount}>
            {t("receive")}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {given ? null : (
          <PatientPicker
            value={patient as PatientSummary | null}
            onChange={(p) => {
              setPatient(p);
              setSelected(null);
              setAmountText(null);
            }}
            error={fe.errors.patientId}
          />
        )}
        {patient ? billing.isPending ? <LoadingBlock rows={2} /> : <Allocation open={open} credit={billing.data?.credit ?? "0.00"} selected={selected} setSelected={setSelected} /> : null}
        <FieldError>{fe.errors.allocations}</FieldError>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="pay-amount" required>
              {t("amountReceived")}
            </Label>
            <MoneyInput id="pay-amount" data-autofocus value={amount} onChange={(e) => setAmountText(e.target.value)} aria-invalid={!!fe.errors.amount || undefined} />
            <FieldError>{fe.errors.amount}</FieldError>
          </div>
          <div>
            <Label htmlFor="pay-method" required>
              {t("method")}
            </Label>
            <Select id="pay-method" value={method} onChange={(e) => setMethodId(e.target.value)}>
              {(methods.data ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name[locale] ?? m.name.en ?? m.printLabel}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="pay-ref">{t("reference")}</Label>
            <Input id="pay-ref" dir="ltr" maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>
        </div>
        {parseMoney(amount) && moneyToMinor(parseMoney(amount)!) > moneyToMinor(allocTotal) ? (
          <p className="text-sm text-muted">{t("extraBecomesCredit", { amount: addMoney(parseMoney(amount)!, `-${allocTotal}`) })}</p>
        ) : null}
        {fe.formError ? (
          <p role="alert" className="rounded-xl bg-danger-surface px-4 py-3 text-sm text-danger">
            {fe.formError}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

export function ReceivePaymentDialog({ open, ...rest }: { open: boolean; patient?: Ref | null; invoiceId?: string; onClose: () => void }) {
  return open ? <Body {...rest} /> : null;
}
