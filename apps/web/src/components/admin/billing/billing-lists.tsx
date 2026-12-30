"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { FaBan, FaHandHoldingDollar, FaMoneyBillTransfer, FaPrint, FaRotateLeft } from "react-icons/fa6";
import { PERMISSIONS, addMoney, moneyToMinor, type InvoiceView, type Locale, type PaymentView } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import { useMe } from "@/lib/api/auth";
import { dateTimeLabel, digitsFor } from "@/lib/format";
import { Badge } from "../ui/badge";
import { Button, IconButton } from "../ui/button";
import { ApplyCreditDialog, InvoiceStatusBadge, PatientCell, ReasonDialog, RefundDialog } from "./billing-actions";
import { Money } from "./money";
import { ReceivePaymentDialog } from "./payment-dialog";

export function useBillingPerms() {
  const perms = useMe().data?.permissions ?? [];
  return {
    create: perms.includes(PERMISSIONS.PAYMENTS_CREATE),
    reverse: perms.includes(PERMISSIONS.PAYMENTS_REVERSE),
    refund: perms.includes(PERMISSIONS.PAYMENTS_REFUND),
    expenses: perms.includes(PERMISSIONS.EXPENSES_READ),
    manageExpenses: perms.includes(PERMISSIONS.EXPENSES_MANAGE),
    ledger: perms.includes(PERMISSIONS.REPORTS_FINANCIAL) || perms.includes(PERMISSIONS.EXPENSES_READ),
    services: perms.includes(PERMISSIONS.SERVICES_MANAGE),
  };
}

export function InvoiceList({ invoices, showPatient = true }: { invoices: InvoiceView[]; showPatient?: boolean }) {
  const t = useTranslations("billing");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const can = useBillingPerms();
  const [paying, setPaying] = useState<InvoiceView | null>(null);
  const [voiding, setVoiding] = useState<InvoiceView | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  return (
    <>
      <ul className="divide-y divide-border">
        {invoices.map((inv) => (
          <li key={inv.id} className="py-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button type="button" className="min-w-0 text-start" aria-expanded={open === inv.id} onClick={() => setOpen(open === inv.id ? null : inv.id)}>
                <span dir="ltr" className="font-mono font-semibold">
                  {inv.invoiceNo}
                </span>{" "}
                <span className="text-muted">· {dateTimeLabel(inv.issuedAt, locale, digits)}</span>
                {showPatient ? (
                  <span className="mt-0.5 block">
                    <PatientCell p={inv.patient} />
                  </span>
                ) : null}
              </button>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-end">
                  <Money value={inv.total} strong />
                  {inv.status !== "void" && moneyToMinor(inv.balanceDue) > 0n ? (
                    <span className="block text-xs text-danger">
                      {t("due")} <Money value={inv.balanceDue} />
                    </span>
                  ) : null}
                </span>
                <InvoiceStatusBadge status={inv.status} />
                {can.create && (inv.status === "issued" || inv.status === "partially_paid") ? (
                  <Button size="sm" variant="primary" icon={<FaHandHoldingDollar aria-hidden="true" />} onClick={() => setPaying(inv)}>
                    {t("pay")}
                  </Button>
                ) : null}
                {can.reverse && inv.status !== "void" ? (
                  <IconButton label={`${t("voidInvoice")} ${inv.invoiceNo}`} onClick={() => setVoiding(inv)}>
                    <FaBan aria-hidden="true" />
                  </IconButton>
                ) : null}
              </div>
            </div>
            {open === inv.id ? (
              <div className="glass-subtle mt-2 rounded-2xl p-3">
                <table className="w-full text-sm" dir="ltr">
                  <tbody>
                    {inv.items.map((i) => (
                      <tr key={i.id}>
                        <td className="py-1 pe-3">{i.description}</td>
                        <td className="py-1 pe-3 text-muted">× {i.quantity}</td>
                        <td className="py-1 text-end">
                          <Money value={i.amount} />
                        </td>
                      </tr>
                    ))}
                    {moneyToMinor(inv.discount) > 0n ? (
                      <tr>
                        <td className="py-1 pe-3 text-muted" colSpan={2}>
                          {t("discount")}
                        </td>
                        <td className="py-1 text-end">
                          − <Money value={inv.discount} />
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
                {inv.payments.length ? (
                  <p className="mt-2 text-xs text-muted">
                    {t("paidBy")}{" "}
                    {inv.payments.map((p, n) => (
                      <span key={p.paymentId}>
                        {n ? ", " : ""}
                        <span dir="ltr">{p.receiptNo}</span> (<Money value={p.amount} />)
                      </span>
                    ))}
                  </p>
                ) : null}
                {inv.voided ? (
                  <p className="mt-2 text-xs text-danger">
                    {t("voidedBecause")} {inv.voided.reason} {inv.voided.by ? `· ${inv.voided.by}` : ""}
                  </p>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <ReceivePaymentDialog open={!!paying} patient={paying?.patient} invoiceId={paying?.id} onClose={() => setPaying(null)} />
      {voiding ? <ReasonDialog kind="void" target={{ id: voiding.id, label: voiding.invoiceNo }} onClose={() => setVoiding(null)} /> : null}
    </>
  );
}

export function PaymentList({ payments, showPatient = true }: { payments: PaymentView[]; showPatient?: boolean }) {
  const t = useTranslations("billing");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const can = useBillingPerms();
  const [reversing, setReversing] = useState<PaymentView | null>(null);
  const [refunding, setRefunding] = useState<PaymentView | null>(null);
  const [applying, setApplying] = useState<PaymentView | null>(null);

  return (
    <>
      <ul className="divide-y divide-border">
        {payments.map((p) => {
          const credit = moneyToMinor(p.credit) > 0n;
          return (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <div className="min-w-0">
                <span dir="ltr" className="font-mono font-semibold">
                  {p.receiptNo}
                </span>{" "}
                <span className="text-muted">
                  · {dateTimeLabel(p.receivedAt, locale, digits)} · {p.method.name[locale] ?? p.method.printLabel}
                  {p.receivedBy ? ` · ${p.receivedBy}` : ""}
                </span>
                {showPatient ? (
                  <span className="mt-0.5 block">
                    <PatientCell p={p.patient} />
                  </span>
                ) : null}
                <span className="mt-0.5 block text-xs text-muted">
                  {p.allocations.length ? (
                    <>
                      {t("paysInvoices")}{" "}
                      {p.allocations.map((a, n) => (
                        <span key={a.invoiceId + n} className={a.invoiceVoid ? "line-through" : ""}>
                          {n ? ", " : ""}
                          <span dir="ltr">{a.invoiceNo}</span>
                        </span>
                      ))}
                    </>
                  ) : (
                    t("advance")
                  )}
                  {p.refunds.length ? (
                    <>
                      {" · "}
                      {t("refundedAmount")} <Money value={addMoney("0.00", ...p.refunds.map((r) => r.amount))} />
                    </>
                  ) : null}
                  {p.reversalReason ? ` · ${t("reversedBecause")} ${p.reversalReason}` : ""}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`text-end ${p.status === "reversed" ? "text-muted line-through" : ""}`}>
                  <Money value={p.amount} strong />
                </span>
                {p.status === "reversed" ? <Badge tone="danger">{t("reversed")}</Badge> : null}
                {credit ? (
                  <Badge tone="info">
                    {t("credit")} <Money value={p.credit} />
                  </Badge>
                ) : null}
                <Link
                  href={`/admin/print/receipt/${p.id}`}
                  target="_blank"
                  aria-label={`${t("printReceipt")} ${p.receiptNo ?? ""}`}
                  title={t("printReceipt")}
                  className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-foreground/10 hover:text-foreground"
                >
                  <FaPrint aria-hidden="true" />
                </Link>
                {p.status === "completed" && credit && can.create ? (
                  <IconButton label={t("applyCredit")} onClick={() => setApplying(p)}>
                    <FaMoneyBillTransfer aria-hidden="true" />
                  </IconButton>
                ) : null}
                {p.status === "completed" && credit && can.refund ? (
                  <Button size="sm" variant="ghost" onClick={() => setRefunding(p)}>
                    {t("refund")}
                  </Button>
                ) : null}
                {p.status === "completed" && !p.refunds.length && can.reverse ? (
                  <IconButton label={`${t("reversePayment")} ${p.receiptNo ?? ""}`} onClick={() => setReversing(p)}>
                    <FaRotateLeft aria-hidden="true" />
                  </IconButton>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {reversing ? <ReasonDialog kind="reverse" target={{ id: reversing.id, label: reversing.receiptNo ?? "" }} onClose={() => setReversing(null)} /> : null}
      {refunding ? <RefundDialog payment={refunding} onClose={() => setRefunding(null)} /> : null}
      {applying ? <ApplyCreditDialog payment={applying} onClose={() => setApplying(null)} /> : null}
    </>
  );
}
