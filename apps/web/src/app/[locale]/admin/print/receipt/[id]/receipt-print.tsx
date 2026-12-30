"use client";

import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
import { FaArrowLeft, FaFilePdf, FaPrint } from "react-icons/fa6";
import { moneyToMinor, type ReceiptPrintView } from "@arya-hms/shared";
import { markReceiptPrinted, useReceipt } from "@/lib/api/billing";
import { useRuntimeMessage } from "@/lib/use-message";
import { LoadingBlock } from "@/components/admin/ui/states";
import { PrintErrorState } from "@/components/admin/clinic/print-name-gate";

type Format = "a5" | "thermal";

function readFormat(): Format {
  try {
    return localStorage.getItem("dk-receipt-format") === "thermal" ? "thermal" : "a5";
  } catch {
    return "a5";
  }
}
function subscribeStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

const TITLE: Record<string, string> = { mr: "Mr.", ms: "Ms.", mrs: "Mrs.", master: "Master", miss: "Miss", dr: "Dr." };
const GUARDIAN: Record<string, string> = { son_of: "S/o", daughter_of: "D/o", wife_of: "W/o", care_of: "C/o" };
const SEX: Record<string, string> = { male: "M", female: "F", other: "O" };

const amount = (v: string) => new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v as unknown as number);
const kabul = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kabul", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true }).format(new Date(iso));

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[5.6rem_0.6rem_1fr] leading-5">
      <span className="font-semibold">{label}</span>
      <span>:</span>
      <span className="break-words">{children}</span>
    </div>
  );
}

function Bill({ d, format, duplicate, runAt }: { d: ReceiptPrintView; format: Format; duplicate: boolean; runAt: string }) {
  const p = d.patient;
  const name = [p.title ? TITLE[p.title] : "", p.nameLatin].filter(Boolean).join(" ").toUpperCase();
  const thermal = format === "thermal";
  const total = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-3 ${strong ? "font-bold" : ""}`}>
      <span>{label}</span>
      <span className="tabular-nums">{amount(value)}</span>
    </div>
  );

  return (
    <article
      className={`relative bg-white text-black ${thermal ? "w-[72mm] text-[11px]" : "min-h-[186mm] w-[128mm] text-[12px]"} flex flex-col`}
      style={{ fontFamily: "var(--font-sans)" }}
    >
      {duplicate || d.status === "reversed" ? (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="-rotate-12 rounded border-4 border-black/25 px-4 py-1 text-4xl font-black tracking-widest text-black/25">
            {d.status === "reversed" ? "REVERSED" : "DUPLICATE"}
          </span>
        </div>
      ) : null}

      <header className={`flex ${thermal ? "flex-col items-center gap-1 text-center" : "items-center justify-between gap-3"} border-b-2 border-black pb-2`}>
        <div className={thermal ? "" : "min-w-0"}>
          <p className={`${thermal ? "text-[13px]" : "text-[15px]"} font-bold uppercase`}>{d.clinic.name}</p>
          <p className="text-[11px] font-semibold tracking-[0.2em]">OUT PATIENT BILL</p>
        </div>
        {d.clinic.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={d.clinic.logoUrl} alt="" className="max-h-12 max-w-24 object-contain" />
        ) : null}
      </header>
      {duplicate ? <p className="mt-1 text-center text-[11px] font-bold tracking-widest">*** DUPLICATE ***</p> : null}
      {d.status === "reversed" ? <p className="mt-1 text-center text-[11px] font-bold tracking-widest">*** PAYMENT REVERSED ***</p> : null}

      <div className={`mt-2 grid gap-x-4 ${thermal ? "grid-cols-1" : "grid-cols-2"}`}>
        <div>
          <Field label="Receipt No">{d.receiptNo}</Field>
          <Field label="Name">
            <b>{name}</b>
          </Field>
          <Field label="Guardian">{p.guardianRelation && p.guardianNameLatin ? `${GUARDIAN[p.guardianRelation]} ${p.guardianNameLatin.toUpperCase()}` : "—"}</Field>
          <Field label="Receipt Date">{kabul(d.issuedAt)}</Field>
          <Field label="Consultant">{d.visit?.consultant ?? "—"}</Field>
        </div>
        <div>
          <Field label="Patient ID">{p.patientCode}</Field>
          <Field label="Age/Sex">
            {p.ageYears != null ? `${p.ageYears} Yrs` : "—"} / {SEX[p.sex] ?? "—"}
          </Field>
          <Field label="Reg. No">{d.visit?.visitNo ?? "—"}</Field>
          <Field label="Phone">{p.phone ?? "—"}</Field>
        </div>
      </div>

      <table className="mt-3 w-full border-collapse">
        <thead>
          <tr className="border-y border-black">
            <th className="py-1 text-start">Description</th>
            <th className="py-1 text-end">Amount ({d.currency})</th>
          </tr>
        </thead>
        <tbody>
          {d.lines.map((l, i) => (
            <tr key={i} className="border-b border-black/20 align-top">
              <td className="py-1 pe-2">
                {l.description}
                {l.quantity > 1 ? ` × ${l.quantity}` : ""}
              </td>
              <td className="py-1 text-end tabular-nums">{amount(l.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className={`mt-2 space-y-0.5 ${thermal ? "" : "ms-auto w-56"}`}>
        {total("Total", d.total)}
        {moneyToMinor(d.discount) > 0n ? total("Discount", d.discount) : null}
        {total("Paid", d.paid, true)}
        {moneyToMinor(d.balanceDue) > 0n ? total("Balance Due", d.balanceDue, true) : null}
      </div>

      <p className="mt-3 leading-5">
        Received with thanks from <b>{name}</b> a sum of Afghani <b>{d.amountInWords}</b> only.
      </p>
      <p className="mt-1 font-bold uppercase">Payment by {d.paymentLabel}</p>

      <div className="mt-auto pt-8">
        <div className={`${thermal ? "" : "ms-auto"} w-40 border-t border-black pt-0.5 text-center`}>Auth. Sign.</div>
        <footer className={`mt-3 border-t-2 border-black pt-1.5 text-center text-[10px] leading-4`}>
          {d.clinic.address ? <p>{d.clinic.address}</p> : null}
          {d.clinic.phones.length ? <p>Mobile: {d.clinic.phones.join(", ")}</p> : null}
          {d.clinic.email ? <p>Email: {d.clinic.email}</p> : null}
          <p>
            Run: {kabul(runAt)}
            {d.receivedBy ? ` · ${d.receivedBy}` : ""}
          </p>
        </footer>
      </div>
    </article>
  );
}

export function ReceiptPrint({ id, forced }: { id: string; forced?: Format }) {
  const t = useTranslations("billing");
  const message = useRuntimeMessage();
  const query = useReceipt(id);
  // The paper size is a per-device convenience (A5 printer vs. thermal printer at the desk).
  const saved = useSyncExternalStore(subscribeStorage, readFormat, () => "a5" as Format);
  const [picked, setFormat] = useState<Format | null>(null);
  const format = forced ?? picked ?? saved;
  const [printed, setPrinted] = useState<{ count: number; duplicate: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runAt, setRunAt] = useState(() => new Date().toISOString());

  const choose = (f: Format) => {
    setFormat(f);
    try {
      localStorage.setItem("dk-receipt-format", f);
    } catch {
      /* private mode: keep the choice for this page only */
    }
  };

  const print = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await markReceiptPrinted(id);
      setPrinted({ count: res.printCount, duplicate: res.duplicate });
      setRunAt(new Date().toISOString());
      requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  // Shown as DUPLICATE when it has been printed before (the next print is a reprint).
  const duplicate = printed ? printed.duplicate : (query.data?.printCount ?? 0) > 0;
  const page = format === "thermal" ? "@page { size: 80mm auto; margin: 4mm; }" : "@page { size: A5 portrait; margin: 10mm; }";

  return (
    <div className="min-h-dvh bg-neutral-200 print:bg-white">
      <style>{`${page} @media print { html, body { background: #fff !important; } }`}</style>
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 bg-neutral-900 px-4 py-3 text-white print:hidden">
        <button type="button" onClick={() => window.close()} className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm hover:bg-white/10">
          <FaArrowLeft aria-hidden="true" className="rtl:rotate-180" /> {t("close")}
        </button>
        <div role="radiogroup" aria-label={t("paperSize")} className="flex rounded-full bg-white/10 p-1 text-sm">
          {(["a5", "thermal"] as const).map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={format === f}
              onClick={() => choose(f)}
              className={`rounded-full px-3 py-1 ${format === f ? "bg-white text-neutral-900" : "text-white/80 hover:text-white"}`}
            >
              {t(`paper.${f}`)}
            </button>
          ))}
        </div>
        <p className="text-sm text-white/75" aria-live="polite">
          {error ?? (printed ? t("printedTimes", { count: printed.count }) : duplicate ? t("willPrintDuplicate") : t("printHelp"))}
        </p>
        <a
          href={`/api/v1/payments/${id}/receipt/pdf?format=${format}`}
          className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-white ring-1 ring-white/40 hover:bg-white/10"
        >
          <FaFilePdf aria-hidden="true" /> {t("downloadPdf")}
        </a>
        <button
          type="button"
          onClick={print}
          disabled={!query.data || busy}
          className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-neutral-900 disabled:opacity-50"
        >
          <FaPrint aria-hidden="true" /> {t("print")}
        </button>
      </div>
      <main dir="ltr" lang="en" className="px-3 py-6 print:p-0" {...(query.isSuccess ? { "data-print-ready": "" } : {})} {...(query.isError ? { "data-print-error": "" } : {})}>
        {query.isPending ? (
          <div className="mx-auto max-w-md rounded-xl bg-white p-8">
            <LoadingBlock rows={6} />
          </div>
        ) : query.isError ? (
          <div className="mx-auto max-w-md rounded-xl bg-white p-8 text-black">
            <PrintErrorState error={query.error} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <div className={`mx-auto w-fit bg-white shadow-xl print:p-0 print:shadow-none ${format === "thermal" ? "p-[4mm]" : "p-[10mm]"}`}>
            <Bill d={query.data} format={format} duplicate={duplicate} runAt={runAt} />
          </div>
        )}
      </main>
    </div>
  );
}
