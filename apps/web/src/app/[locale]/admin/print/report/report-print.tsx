"use client";

import { useTranslations } from "next-intl";
import { FaPrint } from "react-icons/fa6";
import type { Locale, ReportType } from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { useReport } from "@/lib/api/reports";
import { digitsFor } from "@/lib/format";
import { ReportView } from "@/components/admin/reports/report-view";
import { ErrorState, LoadingBlock } from "@/components/admin/ui/states";

export function ReportPrint({ type, from, to, locale }: { type: ReportType; from: string; to: string; locale: Locale }) {
  const t = useTranslations("reports");
  const me = useMe();
  const report = useReport({ type, from, to, locale });
  const ready = report.isSuccess && me.isSuccess;
  return (
    <div className="print-light min-h-dvh bg-neutral-200 text-black print:bg-white">
      <style>{`@page { size: A4 portrait; margin: 12mm; } @media print { html, body { background: #fff !important; } }`}</style>
      <div className="sticky top-0 z-10 flex items-center justify-end gap-3 bg-neutral-900 px-4 py-3 text-white print:hidden">
        <button type="button" onClick={() => window.print()} disabled={!ready} className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-neutral-900 disabled:opacity-50">
          <FaPrint aria-hidden="true" /> {t("print")}
        </button>
      </div>
      <main className="mx-auto max-w-[186mm] bg-white p-[10mm] shadow-xl print:max-w-none print:p-0 print:shadow-none" {...(ready ? { "data-print-ready": "" } : {})} {...(report.isError ? { "data-print-error": "" } : {})}>
        {report.isError ? <ErrorState error={report.error} /> : ready ? <ReportView doc={report.data} digits={digitsFor(me.data, locale)} print /> : <LoadingBlock rows={8} />}
      </main>
    </div>
  );
}
