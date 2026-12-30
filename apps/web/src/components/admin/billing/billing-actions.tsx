"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { minorToMoney, moneyToMinor, type InvoiceView, type Locale, type PaymentView } from "@arya-hms/shared";
import { useAllocate, usePatientBilling, useRefund, useReversePayment, useVoidInvoice } from "@/lib/api/billing";
import { patientName } from "@/lib/format";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { FieldError, Label, Select, Textarea } from "../ui/field";
import { useToast } from "../ui/toast";
import { useFieldErrors } from "../clinic/use-field-errors";
import { Money, MoneyInput } from "./money";

export function InvoiceStatusBadge({ status }: { status: InvoiceView["status"] }) {
  const t = useTranslations("billing");
  const tone = status === "paid" ? "success" : status === "partially_paid" ? "warning" : status === "void" ? "neutral" : "info";
  return <Badge tone={tone}>{t(`invoiceStatus.${status}`)}</Badge>;
}

/** Void an invoice or reverse a payment: both need a written reason and cannot be undone. */
export function ReasonDialog({
  kind,
  target,
  onClose,
}: {
  kind: "void" | "reverse";
  target: { id: string; label: string };
  onClose: () => void;
}) {
  const t = useTranslations("billing");
  const toast = useToast();
  const voidInvoice = useVoidInvoice();
  const reverse = useReversePayment();
  const fe = useFieldErrors();
  const [reason, setReason] = useState("");
  const pending = voidInvoice.isPending || reverse.isPending;
  const submit = async () => {
    fe.clear();
    try {
      if (kind === "void") await voidInvoice.mutateAsync({ id: target.id, reason });
      else await reverse.mutateAsync({ id: target.id, reason });
      toast("success", kind === "void" ? t("invoiceVoided") : t("paymentReversed"));
      onClose();
    } catch (err) {
      fe.take(err);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={kind === "void" ? t("voidInvoice") : t("reversePayment")}
      description={target.label}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button variant="danger" onClick={submit} loading={pending}>
            {kind === "void" ? t("voidInvoice") : t("reversePayment")}
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-muted">{kind === "void" ? t("voidHelp") : t("reverseHelp")}</p>
      <Label htmlFor="reason-text" required>
        {t("reason")}
      </Label>
      <Textarea id="reason-text" data-autofocus rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={!!fe.errors.reason || undefined} />
      <FieldError>{fe.errors.reason ?? fe.formError}</FieldError>
    </Dialog>
  );
}

export function RefundDialog({ payment, onClose }: { payment: PaymentView; onClose: () => void }) {
  const t = useTranslations("billing");
  const toast = useToast();
  const refund = useRefund();
  const fe = useFieldErrors();
  const [amount, setAmount] = useState(payment.credit);
  const [reason, setReason] = useState("");
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("refund")}
      description={payment.receiptNo ?? ""}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button
            variant="danger"
            loading={refund.isPending}
            onClick={async () => {
              fe.clear();
              try {
                await refund.mutateAsync({ id: payment.id, amount, reason });
                toast("success", t("refunded"));
                onClose();
              } catch (err) {
                fe.take(err);
              }
            }}
          >
            {t("refund")}
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-muted">
        {t("refundHelp")} <Money value={payment.credit} strong />
      </p>
      <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
        <div>
          <Label htmlFor="rf-amount" required>
            {t("amount")}
          </Label>
          <MoneyInput id="rf-amount" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!fe.errors.amount || undefined} />
          <FieldError>{fe.errors.amount}</FieldError>
        </div>
        <div>
          <Label htmlFor="rf-reason" required>
            {t("reason")}
          </Label>
          <Textarea id="rf-reason" data-autofocus rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={!!fe.errors.reason || undefined} />
          <FieldError>{fe.errors.reason}</FieldError>
        </div>
      </div>
      <FieldError>{fe.formError}</FieldError>
    </Dialog>
  );
}

/** Use a payment's unused credit to pay another invoice of the same patient. */
export function ApplyCreditDialog({ payment, onClose }: { payment: PaymentView; onClose: () => void }) {
  const t = useTranslations("billing");
  const toast = useToast();
  const allocate = useAllocate();
  const billing = usePatientBilling(payment.patient.id);
  const fe = useFieldErrors();
  const open = (billing.data?.invoices ?? []).filter((i) => i.status === "issued" || i.status === "partially_paid");
  const [invoiceId, setInvoiceId] = useState("");
  const chosen = open.find((i) => i.id === (invoiceId || open[0]?.id));
  const suggested = chosen ? minorToMoney([moneyToMinor(chosen.balanceDue), moneyToMinor(payment.credit)].sort((a, b) => (a < b ? -1 : 1))[0]!) : "";
  const [amount, setAmount] = useState<string | null>(null);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("applyCredit")}
      description={`${payment.receiptNo ?? ""}`}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button
            variant="primary"
            disabled={!chosen}
            loading={allocate.isPending}
            onClick={async () => {
              fe.clear();
              try {
                await allocate.mutateAsync({ paymentId: payment.id, invoiceId: chosen!.id, amount: amount ?? suggested });
                toast("success", t("creditApplied"));
                onClose();
              } catch (err) {
                fe.take(err);
              }
            }}
          >
            {t("applyCredit")}
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-muted">
        {t("creditAvailable")} <Money value={payment.credit} strong />
      </p>
      {!open.length && !billing.isPending ? (
        <p className="text-sm text-muted">{t("noOpenInvoices")}</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
          <div>
            <Label htmlFor="ac-invoice">{t("invoice")}</Label>
            <Select id="ac-invoice" value={chosen?.id ?? ""} onChange={(e) => { setInvoiceId(e.target.value); setAmount(null); }}>
              {open.map((i) => (
                <option key={i.id} value={i.id} dir="ltr">
                  {i.invoiceNo}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="ac-amount">{t("amount")}</Label>
            <MoneyInput id="ac-amount" value={amount ?? suggested} onChange={(e) => setAmount(e.target.value)} />
            <FieldError>{fe.errors.amount}</FieldError>
          </div>
        </div>
      )}
      <FieldError>{fe.formError}</FieldError>
    </Dialog>
  );
}

/** Small helper so lists can show "Name · P00012". */
export function PatientCell({ p }: { p: { id: string; patientCode: string; nameLatin: string | null; nameLocal: string | null } }) {
  const locale = useLocale() as Locale;
  return (
    <>
      <span className="font-medium">{patientName(p, locale)}</span>
      <span className="ms-2 font-mono text-xs text-muted" dir="ltr">
        {p.patientCode}
      </span>
    </>
  );
}
