"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { FaChevronLeft, FaChevronRight, FaFileInvoice, FaHandHoldingDollar, FaPen, FaPlus } from "react-icons/fa6";
import { addMoney, formatDigits, type Locale, type PageMeta } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import { useMe } from "@/lib/api/auth";
import {
  useBalances,
  useBillingSummary,
  useExpenseCategories,
  useExpenses,
  useInvoices,
  useLedger,
  usePayments,
  useServices,
} from "@/lib/api/billing";
import { addDays, dateTimeLabel, dayLabel, digitsFor, kabulDate } from "@/lib/format";
import { PatientCell } from "@/components/admin/billing/billing-actions";
import { InvoiceList, PaymentList, useBillingPerms } from "@/components/admin/billing/billing-lists";
import { ExpenseDialog } from "@/components/admin/billing/catalog-dialogs";
import { NewInvoiceDialog } from "@/components/admin/billing/invoice-dialog";
import { Money } from "@/components/admin/billing/money";
import { ReceivePaymentDialog } from "@/components/admin/billing/payment-dialog";
import { ExpenseReverse } from "@/components/admin/billing/expense-reverse";
import { Badge } from "@/components/admin/ui/badge";
import { Button, IconButton } from "@/components/admin/ui/button";
import { Card, PageHeader } from "@/components/admin/ui/card";
import { Input, Label, Select } from "@/components/admin/ui/field";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/admin/ui/states";
import { Tabs } from "@/components/admin/ui/tabs";

type Tab = "overview" | "invoices" | "payments" | "expenses" | "ledger" | "services";

function Pager({ meta, onPage }: { meta?: PageMeta; onPage: (p: number) => void }) {
  const t = useTranslations("billing");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <nav aria-label={t("pages")} className="mt-4 flex items-center justify-between gap-3 text-sm">
      <Button size="sm" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
        {t("previous")}
      </Button>
      <span className="text-muted">{t("pageOf", { page: formatDigits(meta.page, digits), total: formatDigits(meta.totalPages, digits) })}</span>
      <Button size="sm" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>
        {t("next")}
      </Button>
    </nav>
  );
}

function useDebounced(text: string) {
  const [v, setV] = useState(text);
  useEffect(() => {
    const h = setTimeout(() => setV(text.trim()), 250);
    return () => clearTimeout(h);
  }, [text]);
  return v;
}

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "in" | "out" }) {
  return (
    <div className="glass-subtle rounded-2xl p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-1 text-lg font-semibold ${tone === "in" ? "text-success" : tone === "out" ? "text-danger" : ""}`}>{value}</p>
    </div>
  );
}

function Overview() {
  const t = useTranslations("billing");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const can = useBillingPerms();
  const [today] = useState(() => kabulDate(new Date()));
  const [date, setDate] = useState(today);
  const summary = useBillingSummary(date);
  const [text, setText] = useState("");
  const q = useDebounced(text);
  const [page, setPage] = useState(1);
  const balances = useBalances({ q, page, pageSize: 20 });
  const [paying, setPaying] = useState<{ id: string; patientCode: string; nameLatin: string | null; nameLocal: string | null; phone: string | null } | null>(null);
  const rtl = locale !== "en";
  const s = summary.data;

  return (
    <div className="space-y-5">
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-1">
          <IconButton label={t("previousDay")} onClick={() => setDate((d) => addDays(d, -1))}>
            {rtl ? <FaChevronRight aria-hidden="true" /> : <FaChevronLeft aria-hidden="true" />}
          </IconButton>
          <Button size="sm" variant={date === today ? "primary" : "secondary"} onClick={() => setDate(today)}>
            {t("today")}
          </Button>
          <IconButton label={t("nextDay")} onClick={() => setDate((d) => addDays(d, 1))} disabled={date >= today}>
            {rtl ? <FaChevronLeft aria-hidden="true" /> : <FaChevronRight aria-hidden="true" />}
          </IconButton>
          <h2 className="ms-2 font-semibold" aria-live="polite">
            {dayLabel(date, locale, digits)}
          </h2>
        </div>
        {summary.isPending ? (
          <LoadingBlock rows={2} />
        ) : summary.isError ? (
          <ErrorState error={summary.error} onRetry={() => summary.refetch()} />
        ) : s ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label={t("received")} value={<Money value={s.paymentsIn} />} tone="in" />
            <Stat label={t("refundsAndReversals")} value={<Money value={addMoney(s.refundsOut, s.reversals)} />} tone="out" />
            <Stat label={t("expenses")} value={<Money value={s.expensesOut} />} tone="out" />
            <Stat label={t("net")} value={<Money value={s.net} />} />
            <Stat label={t("invoicesIssued")} value={formatDigits(s.invoicesIssued, digits)} />
            <Stat label={t("outstandingTotal")} value={<Money value={s.outstanding} />} />
          </div>
        ) : null}
      </Card>

      <Card>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{t("whoOwes")}</h2>
            <p className="text-sm text-muted">{t("whoOwesHelp")}</p>
          </div>
          <div className="w-64 max-w-full">
            <Label htmlFor="bal-q" className="sr-only">
              {t("searchPatient")}
            </Label>
            <Input id="bal-q" type="search" placeholder={t("searchPatient")} value={text} onChange={(e) => { setText(e.target.value); setPage(1); }} />
          </div>
        </div>
        {balances.isPending ? (
          <LoadingBlock rows={4} />
        ) : balances.isError ? (
          <ErrorState error={balances.error} onRetry={() => balances.refetch()} />
        ) : !balances.data.data.length ? (
          <EmptyState title={t("nobodyOwes")} />
        ) : (
          <>
            <ul className="divide-y divide-border">
              {balances.data.data.map((b) => (
                <li key={b.patient.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                  <Link href={`/admin/patients/${b.patient.id}`} className="hover:text-primary">
                    <PatientCell p={b.patient} />
                  </Link>
                  <div className="flex items-center gap-3">
                    <span className="text-end">
                      <Money value={b.balance} strong className="text-danger" />
                      <span className="block text-xs text-muted">
                        {t("of")} <Money value={b.totalInvoiced} />
                      </span>
                    </span>
                    {can.create ? (
                      <Button size="sm" icon={<FaHandHoldingDollar aria-hidden="true" />} onClick={() => setPaying(b.patient)}>
                        {t("pay")}
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
            <Pager meta={balances.data.meta} onPage={setPage} />
          </>
        )}
      </Card>
      <ReceivePaymentDialog open={!!paying} patient={paying} onClose={() => setPaying(null)} />
    </div>
  );
}

function InvoicesTab() {
  const t = useTranslations("billing");
  const [text, setText] = useState("");
  const q = useDebounced(text);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const list = useInvoices({ q, status, page, pageSize: 25 });
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="w-64 max-w-full">
          <Label htmlFor="inv-q" className="sr-only">
            {t("searchInvoices")}
          </Label>
          <Input id="inv-q" type="search" placeholder={t("searchInvoices")} value={text} onChange={(e) => { setText(e.target.value); setPage(1); }} />
        </div>
        <div>
          <Label htmlFor="inv-status" className="sr-only">
            {t("status")}
          </Label>
          <Select id="inv-status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">{t("allInvoices")}</option>
            <option value="outstanding">{t("outstanding")}</option>
            {(["issued", "partially_paid", "paid", "void"] as const).map((s) => (
              <option key={s} value={s}>
                {t(`invoiceStatus.${s}`)}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {list.isPending ? (
        <LoadingBlock rows={5} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !list.data.data.length ? (
        <EmptyState title={t("noInvoices")} />
      ) : (
        <>
          <InvoiceList invoices={list.data.data} />
          <Pager meta={list.data.meta} onPage={setPage} />
        </>
      )}
    </Card>
  );
}

function PaymentsTab() {
  const t = useTranslations("billing");
  const [text, setText] = useState("");
  const q = useDebounced(text);
  const [page, setPage] = useState(1);
  const list = usePayments({ q, page, pageSize: 25 });
  return (
    <Card>
      <div className="mb-3 w-64 max-w-full">
        <Label htmlFor="pay-q" className="sr-only">
          {t("searchPayments")}
        </Label>
        <Input id="pay-q" type="search" placeholder={t("searchPayments")} value={text} onChange={(e) => { setText(e.target.value); setPage(1); }} />
      </div>
      {list.isPending ? (
        <LoadingBlock rows={5} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !list.data.data.length ? (
        <EmptyState title={t("noPayments")} />
      ) : (
        <>
          <PaymentList payments={list.data.data} />
          <Pager meta={list.data.meta} onPage={setPage} />
        </>
      )}
    </Card>
  );
}

function ExpensesTab() {
  const t = useTranslations("billing");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const can = useBillingPerms();
  const categories = useExpenseCategories();
  const [categoryId, setCategoryId] = useState("");
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const list = useExpenses({ categoryId, page, pageSize: 25 });
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <Label htmlFor="ex-filter" className="sr-only">
            {t("category")}
          </Label>
          <Select id="ex-filter" value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1); }}>
            <option value="">{t("allCategories")}</option>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name[locale] ?? c.name.en}
              </option>
            ))}
          </Select>
        </div>
        {can.manageExpenses ? (
          <Button variant="primary" icon={<FaPlus aria-hidden="true" />} onClick={() => setAdding(true)}>
            {t("newExpense")}
          </Button>
        ) : null}
      </div>
      {list.isPending ? (
        <LoadingBlock rows={5} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !list.data.data.length ? (
        <EmptyState title={t("noExpenses")} />
      ) : (
        <>
          <ul className="divide-y divide-border">
            {list.data.data.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                <div className={`min-w-0 ${e.status === "reversed" ? "text-muted" : ""}`}>
                  <p className="font-medium" dir="auto">
                    {e.description}
                  </p>
                  <p className="text-xs text-muted">
                    {e.category.name[locale] ?? e.category.name.en} · {dateTimeLabel(e.spentAt, locale, digits)}
                    {e.vendor ? ` · ${e.vendor}` : ""}
                    {e.recordedBy ? ` · ${e.recordedBy}` : ""}
                    {e.reversalReason ? ` · ${t("reversedBecause")} ${e.reversalReason}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={e.status === "reversed" ? "line-through" : ""}>
                    <Money value={e.amount} strong />
                  </span>
                  {e.status === "reversed" ? <Badge tone="danger">{t("reversed")}</Badge> : null}
                  {e.status === "recorded" && can.manageExpenses ? <ExpenseReverse expense={e} /> : null}
                </div>
              </li>
            ))}
          </ul>
          <Pager meta={list.data.meta} onPage={setPage} />
        </>
      )}
      <ExpenseDialog open={adding} onClose={() => setAdding(false)} />
    </Card>
  );
}

function LedgerTab() {
  const t = useTranslations("billing");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const list = useLedger({ kind, page, pageSize: 50 });
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-xl text-sm text-muted">{t("ledgerHelp")}</p>
        <div>
          <Label htmlFor="lg-kind" className="sr-only">
            {t("kind")}
          </Label>
          <Select id="lg-kind" value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }}>
            <option value="">{t("allKinds")}</option>
            {(["payment", "payment_reversal", "refund", "expense", "expense_reversal"] as const).map((k) => (
              <option key={k} value={k}>
                {t(`ledgerKinds.${k}`)}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {list.isPending ? (
        <LoadingBlock rows={6} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !list.data.data.length ? (
        <EmptyState title={t("noTransactions")} />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="py-2 pe-3 text-start font-medium">{t("date")}</th>
                  <th className="py-2 pe-3 text-start font-medium">{t("kind")}</th>
                  <th className="py-2 pe-3 text-start font-medium">{t("details")}</th>
                  <th className="py-2 pe-3 text-end font-medium">{t("in")}</th>
                  <th className="py-2 text-end font-medium">{t("out")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {list.data.data.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pe-3 whitespace-nowrap">{dateTimeLabel(r.occurredAt, locale, digits)}</td>
                    <td className="py-2 pe-3">{t(`ledgerKinds.${r.kind}`)}</td>
                    <td className="py-2 pe-3">
                      {r.patient ? <PatientCell p={r.patient} /> : null}
                      {r.reference ? (
                        <span className="ms-2 text-xs text-muted" dir="auto">
                          {r.reference.label}
                        </span>
                      ) : null}
                      {r.reason ? <span className="block text-xs text-muted">{r.reason}</span> : null}
                      {r.by ? <span className="block text-xs text-muted">{r.by}</span> : null}
                    </td>
                    <td className="py-2 pe-3 text-end text-success">{r.direction === "in" ? <Money value={r.amount} /> : ""}</td>
                    <td className="py-2 text-end text-danger">{r.direction === "out" ? <Money value={r.amount} /> : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} onPage={setPage} />
        </>
      )}
    </Card>
  );
}

function ServicesTab() {
  const t = useTranslations("billing");
  const locale = useLocale() as Locale;
  const can = useBillingPerms();
  const list = useServices(true);
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-xl text-sm text-muted">{t("servicesHelp")}</p>
        {can.services ? (
          <Link href="/admin/services" className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-[13.5px] font-semibold text-primary-foreground hover:opacity-90">
            <FaPen aria-hidden="true" /> {t("manageServices")}
          </Link>
        ) : null}
      </div>
      {list.isPending ? (
        <LoadingBlock rows={5} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !list.data.length ? (
        <EmptyState title={t("noServices")} />
      ) : (
        <ul className="divide-y divide-border">
          {list.data.map((s) => (
            <li key={s.id} className={`flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm ${s.isActive ? "" : "text-muted"}`}>
              <div className="min-w-0">
                <span dir="ltr" className="font-mono text-xs text-muted">
                  {s.code}
                </span>{" "}
                <b dir="ltr">{s.name}</b>
                {locale !== "en" && s.nameLocal[locale] ? <span className="ms-2">{s.nameLocal[locale]}</span> : null}
                {s.category ? <span className="ms-2 text-xs text-muted">· {s.category}</span> : null}
              </div>
              <div className="flex items-center gap-2">
                <Money value={s.price} strong />
                {!s.isActive ? <Badge>{t("hidden")}</Badge> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function BillingPage() {
  const t = useTranslations("billing");
  const can = useBillingPerms();
  const [tab, setTab] = useState<Tab>("overview");
  const [invoicing, setInvoicing] = useState(false);
  const [paying, setPaying] = useState(false);

  const tabs: { key: Tab; label: string }[] = [
    { key: "overview", label: t("tabs.overview") },
    { key: "invoices", label: t("tabs.invoices") },
    { key: "payments", label: t("tabs.payments") },
    ...(can.expenses ? [{ key: "expenses" as const, label: t("tabs.expenses") }] : []),
    ...(can.ledger ? [{ key: "ledger" as const, label: t("tabs.ledger") }] : []),
    { key: "services", label: t("tabs.services") },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={t("title")}
        description={t("intro")}
        actions={
          can.create ? (
            <>
              <Button icon={<FaFileInvoice aria-hidden="true" />} onClick={() => setInvoicing(true)}>
                {t("newInvoice")}
              </Button>
              <Button variant="primary" icon={<FaHandHoldingDollar aria-hidden="true" />} onClick={() => setPaying(true)}>
                {t("receivePayment")}
              </Button>
            </>
          ) : null
        }
      />
      <div className="mb-5">
        <Tabs label={t("title")} value={tab} onChange={setTab} tabs={tabs} />
      </div>
      {tab === "overview" ? <Overview /> : null}
      {tab === "invoices" ? <InvoicesTab /> : null}
      {tab === "payments" ? <PaymentsTab /> : null}
      {tab === "expenses" ? <ExpensesTab /> : null}
      {tab === "ledger" ? <LedgerTab /> : null}
      {tab === "services" ? <ServicesTab /> : null}
      <NewInvoiceDialog open={invoicing} onClose={() => setInvoicing(false)} />
      <ReceivePaymentDialog open={paying} onClose={() => setPaying(false)} />
    </div>
  );
}
