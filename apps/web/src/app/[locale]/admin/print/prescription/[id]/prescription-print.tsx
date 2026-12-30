"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { FaArrowLeft, FaFilePdf, FaPrint } from "react-icons/fa6";
import { fromCelsius, medicineLabel, type PrescriptionPrintView } from "@arya-hms/shared";
import { markPrinted, usePrescriptionPrint } from "@/lib/api/medical";
import { useRuntimeMessage } from "@/lib/use-message";
import { durationText } from "@/components/admin/medical/prescription-lines";
import { LoadingBlock } from "@/components/admin/ui/states";
import { PrintErrorState } from "@/components/admin/clinic/print-name-gate";

const TITLE: Record<string, string> = { mr: "Mr.", ms: "Ms.", mrs: "Mrs.", master: "Master", miss: "Miss", dr: "Dr." };
const GUARDIAN: Record<string, string> = { son_of: "S/o", daughter_of: "D/o", wife_of: "W/o", care_of: "C/o" };
const SEX: Record<string, string> = { male: "M", female: "F", other: "O" };

const kabul = (iso: string, withTime: boolean) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kabul",
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hour12: true } : {}),
  }).format(new Date(iso));

const dateOnly = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${iso}T00:00:00Z`));

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_0.75rem_1fr] text-[12.5px] leading-6">
      <span className="font-semibold">{label}</span>
      <span>:</span>
      <span>{children}</span>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-4 break-inside-avoid">
      <h2 className="text-[13px] font-bold uppercase tracking-wide underline underline-offset-4">{title}</h2>
      <div className="mt-1.5 text-[13px] leading-6 whitespace-pre-wrap">{children}</div>
    </section>
  );
}

function Sheet({ data, printedAt }: { data: PrescriptionPrintView; printedAt: string }) {
  const { letterhead: lh, patient: pt, visit, vitals, prescription: rx, temperatureUnit: unit } = data;
  const vitalBits: string[] = [];
  if (vitals?.bpSystolic != null && vitals.bpDiastolic != null) vitalBits.push(`BP: ${vitals.bpSystolic}/${vitals.bpDiastolic} mmHg`);
  if (vitals?.pulse != null) vitalBits.push(`Pulse: ${vitals.pulse} /min`);
  if (vitals?.temperatureC != null) vitalBits.push(`Temp: ${fromCelsius(vitals.temperatureC, unit).toFixed(1)} °${unit}`);
  if (vitals?.spo2 != null) vitalBits.push(`SpO2: ${vitals.spo2} %`);
  if (vitals?.weightKg != null) vitalBits.push(`Weight: ${vitals.weightKg} kg`);
  const findings = vitals?.examFindings ?? [];

  return (
    <article className="rx-sheet mx-auto flex min-h-[273mm] w-[186mm] max-w-full flex-col bg-white text-black" style={{ fontFamily: "var(--font-sans)" }}>
      {/* Header: specialty + name (English) · logo · name + specialty (Dari) */}
      <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 border-b-2 border-black pb-3">
        <div className="text-start">
          <p className="text-[12px] font-semibold uppercase tracking-wide">{lh.specialtyEn}</p>
          <p className="text-[18px] font-bold">{lh.doctorNameEn}</p>
        </div>
        <div className="flex h-16 min-w-16 items-center justify-center">
          {lh.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={lh.logoUrl} alt={lh.clinicName} className="max-h-16 max-w-28 object-contain" />
          ) : (
            <span className="text-center text-[12px] font-semibold">{lh.clinicName}</span>
          )}
        </div>
        <div dir="rtl" lang="fa-AF" className="text-start" style={{ fontFamily: "var(--font-rtl)" }}>
          {lh.specialtyFa ? <p className="text-[12px] font-semibold">{lh.specialtyFa}</p> : null}
          {lh.doctorNameFa ? <p className="text-[18px] font-bold">{lh.doctorNameFa}</p> : null}
        </div>
      </header>

      {/* Patient box */}
      <div className="mt-3 grid grid-cols-2 gap-x-6 rounded border border-black px-3 py-2">
        <div>
          <Row label="UHID">{pt.patientCode}</Row>
          <Row label="Name">
            <b>{[pt.title ? TITLE[pt.title] : "", pt.nameLatin].filter(Boolean).join(" ").toUpperCase()}</b>
          </Row>
          <Row label="Age/Sex">
            {pt.ageYears != null ? `${pt.ageYears} Yrs` : "—"} / {SEX[pt.sex] ?? "—"}
          </Row>
          <Row label="Guardian">{pt.guardianRelation && pt.guardianNameLatin ? `${GUARDIAN[pt.guardianRelation]} ${pt.guardianNameLatin.toUpperCase()}` : "—"}</Row>
        </div>
        <div>
          <Row label="Reg No">{visit?.visitNo ?? "—"}</Row>
          <Row label="Reg Date">{visit ? kabul(visit.registeredAt, true) : "—"}</Row>
          <Row label="Print Date">{kabul(printedAt, true)}</Row>
          <Row label="Consultant">{visit?.consultant ?? rx.doctor.nameLatin}</Row>
          <Row label="Ref By">{visit?.referringDoctorName || "—"}</Row>
        </div>
      </div>

      {vitalBits.length || findings.length ? (
        <section className="mt-3 text-[12.5px] leading-6">
          <span className="font-bold">Vital Signs: </span>
          {vitalBits.join("   ·   ")}
          {findings.length ? (
            <div>
              {findings.map((f, i) => (
                <span key={i} className="me-5">
                  <b>{f.system}:</b> {f.finding}
                </span>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {rx.chiefComplaints ? <Section title="Chief Complaints">{rx.chiefComplaints}</Section> : null}
      {rx.provisionalDiagnosis ? <Section title="Provisional Diagnosis">{rx.provisionalDiagnosis}</Section> : null}

      {rx.items.length ? (
        <section className="mt-4">
          <h2 className="text-[13px] font-bold uppercase tracking-wide underline underline-offset-4">Treatment</h2>
          <table className="mt-2 w-full border-collapse text-[12.5px]">
            <thead>
              <tr className="border-y border-black text-start">
                <th className="w-10 py-1.5 pe-2 text-start">SNo</th>
                <th className="py-1.5 pe-2 text-start">Rx</th>
                <th className="py-1.5 pe-2 text-start">Frequency</th>
                <th className="py-1.5 pe-2 text-start">Duration</th>
                <th className="py-1.5 pe-2 text-start">Qty</th>
                <th className="py-1.5 pe-2 text-start">Route</th>
                <th className="py-1.5 text-start">Remarks</th>
              </tr>
            </thead>
            <tbody>
              {rx.items.map((i, n) => (
                <tr key={i.id} className="break-inside-avoid border-b border-black/30 align-top">
                  <td className="py-1.5 pe-2">{n + 1}</td>
                  <td className="py-1.5 pe-2 font-semibold">{medicineLabel(i.medicine)}</td>
                  <td className="py-1.5 pe-2">{i.frequency}</td>
                  <td className="py-1.5 pe-2">{durationText(i.durationValue, i.durationUnit)}</td>
                  <td className="py-1.5 pe-2">{i.quantity ?? ""}</td>
                  <td className="py-1.5 pe-2">{i.route.charAt(0) + i.route.slice(1).toLowerCase()}</td>
                  <td className="py-1.5" dir="auto">
                    {i.remarks ?? ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {rx.instructions ? <Section title="Consultation Request / Patient Instructions">{rx.instructions}</Section> : null}
      {rx.followUpDate ? (
        <p className="mt-4 text-[13px]">
          <b>Follow-up:</b> {dateOnly(rx.followUpDate)}
        </p>
      ) : null}

      <div className="mt-auto pt-14">
        <div className="ms-auto w-56 border-t border-black pt-1 text-center text-[12px]">
          <p className="font-semibold">{rx.doctor.nameLatin}</p>
          <p>Signature</p>
        </div>
        <footer className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-0.5 border-t-2 border-black pt-2 text-center text-[11px]">
          {lh.phones.length ? <span>Phone: {lh.phones.join(", ")}</span> : null}
          {lh.address ? <span>Address: {lh.address}</span> : null}
          {lh.social ? <span>{lh.social.replace(/^https?:\/\/(www\.)?/, "")}</span> : null}
          {lh.email ? <span>Email: {lh.email}</span> : null}
        </footer>
      </div>
    </article>
  );
}

export function PrescriptionPrint({ id }: { id: string }) {
  const t = useTranslations("medical");
  const message = useRuntimeMessage();
  const query = usePrescriptionPrint(id);
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [printedAt, setPrintedAt] = useState(() => new Date().toISOString());

  const print = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await markPrinted(id);
      setCount(res.printCount);
      setPrintedAt(new Date().toISOString());
      // Let React paint the new print date before the print dialog snapshots the page.
      requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  const printed = count ?? query.data?.printCount ?? 0;

  return (
    <div className="min-h-dvh bg-neutral-200 print:bg-white">
      <style>{`@page { size: A4 portrait; margin: 12mm; } @media print { html, body { background: #fff !important; } }`}</style>
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 bg-neutral-900 px-4 py-3 text-white print:hidden">
        <button type="button" onClick={() => window.close()} className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm hover:bg-white/10">
          <FaArrowLeft aria-hidden="true" className="rtl:rotate-180" /> {t("closePrint")}
        </button>
        <p className="text-sm text-white/75" aria-live="polite">
          {error ?? (printed ? t("printedTimes", { count: printed }) : t("printHelp"))}
        </p>
        <a
          href={`/api/v1/prescriptions/${id}/pdf`}
          className="ms-auto inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-white ring-1 ring-white/40 hover:bg-white/10"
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
          <div className="mx-auto max-w-3xl rounded-xl bg-white p-8">
            <LoadingBlock rows={8} />
          </div>
        ) : query.isError ? (
          <div className="mx-auto max-w-xl rounded-xl bg-white p-8 text-black">
            <PrintErrorState error={query.error} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <div className="mx-auto w-fit bg-white p-[12mm] shadow-xl print:w-auto print:p-0 print:shadow-none">
            <Sheet data={query.data} printedAt={printedAt} />
          </div>
        )}
      </main>
    </div>
  );
}
