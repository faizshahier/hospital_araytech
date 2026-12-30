"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { FaFileInvoice, FaHandHoldingDollar } from "react-icons/fa6";
import { moneyToMinor, type PatientSummary } from "@arya-hms/shared";
import { usePatientBilling } from "@/lib/api/billing";
import { Button } from "../ui/button";
import { Card, CardHeader } from "../ui/card";
import { EmptyState, ErrorState, LoadingBlock } from "../ui/states";
import { InvoiceList, PaymentList, useBillingPerms } from "./billing-lists";
import { NewInvoiceDialog } from "./invoice-dialog";
import { Money } from "./money";
import { ReceivePaymentDialog } from "./payment-dialog";

/** The "Billing" tab of the patient profile. */
export function PatientBilling({ patient }: { patient: PatientSummary }) {
  const t = useTranslations("billing");
  const can = useBillingPerms();
  const billing = usePatientBilling(patient.id);
  const [invoicing, setInvoicing] = useState(false);
  const [paying, setPaying] = useState(false);

  if (billing.isPending) return <LoadingBlock rows={4} />;
  if (billing.isError) return <ErrorState error={billing.error} onRetry={() => billing.refetch()} />;
  const b = billing.data;

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <dt className="text-xs text-muted">{t("totalInvoiced")}</dt>
              <dd className="mt-0.5 font-semibold">
                <Money value={b.totalInvoiced} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{t("totalPaid")}</dt>
              <dd className="mt-0.5 font-semibold">
                <Money value={b.totalPaid} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{t("balance")}</dt>
              <dd className={`mt-0.5 font-semibold ${moneyToMinor(b.balance) > 0n ? "text-danger" : ""}`}>
                <Money value={b.balance} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{t("credit")}</dt>
              <dd className="mt-0.5 font-semibold">
                <Money value={b.credit} />
              </dd>
            </div>
          </dl>
          {can.create ? (
            <div className="flex flex-wrap gap-2">
              <Button icon={<FaFileInvoice aria-hidden="true" />} onClick={() => setInvoicing(true)}>
                {t("newInvoice")}
              </Button>
              <Button variant="primary" icon={<FaHandHoldingDollar aria-hidden="true" />} onClick={() => setPaying(true)}>
                {t("receivePayment")}
              </Button>
            </div>
          ) : null}
        </div>
      </Card>
      <Card>
        <CardHeader title={t("tabs.invoices")} level="h3" />
        {b.invoices.length ? <InvoiceList invoices={b.invoices} showPatient={false} /> : <EmptyState title={t("noInvoices")} />}
      </Card>
      <Card>
        <CardHeader title={t("tabs.payments")} level="h3" />
        {b.payments.length ? <PaymentList payments={b.payments} showPatient={false} /> : <EmptyState title={t("noPayments")} />}
      </Card>
      <NewInvoiceDialog open={invoicing} patient={patient} onClose={() => setInvoicing(false)} />
      <ReceivePaymentDialog open={paying} patient={patient} onClose={() => setPaying(false)} />
    </div>
  );
}
