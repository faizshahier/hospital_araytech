"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { FaDownload, FaFileExcel, FaFilePdf } from "react-icons/fa6";
import { LOCALE_INFO, REPORT_TYPES, canRunReport, type Locale, type ReportType } from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { downloadExport, useExports, useReport, useRequestExport } from "@/lib/api/reports";
import { addDaysIso, calToIso, isoToCal, monthLength, shiftMonth, todayIso } from "@/lib/calendar";
import { useRuntimeMessage } from "@/lib/use-message";
import { dateTimeLabel, digitsFor, monthLabel } from "@/lib/format";
import { CalendarPicker } from "@/components/site/calendar-picker";
import { ReportView } from "@/components/admin/reports/report-view";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card, PageHeader } from "@/components/admin/ui/card";
import { Label, Select } from "@/components/admin/ui/field";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/admin/ui/states";
import { Tabs } from "@/components/admin/ui/tabs";
import { useToast } from "@/components/admin/ui/toast";

type Mode = "day" | "month" | "range";

function Exports() {
  const t = useTranslations("reports");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const toast = useToast();
  const message = useRuntimeMessage();
  const list = useExports();
  if (list.isPending) return <LoadingBlock rows={2} />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => list.refetch()} />;
  if (!list.data.length) return <p className="text-sm text-muted">{t("noExports")}</p>;
  return (
    <ul className="divide-y divide-border" aria-live="polite">
      {list.data.map((e) => (
        <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
          <div className="min-w-0">
            <p className="font-medium">
              {e.format === "pdf" ? <FaFilePdf aria-hidden="true" className="me-1.5 inline text-danger" /> : <FaFileExcel aria-hidden="true" className="me-1.5 inline text-success" />}
              {t(`types.${e.type}`)} <span className="text-muted" dir="ltr">({e.from}{e.to !== e.from ? ` → ${e.to}` : ""})</span>
            </p>
            <p className="text-xs text-muted">
              {dateTimeLabel(e.createdAt, locale, digits)}
              {e.requestedBy ? ` · ${e.requestedBy}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={e.status === "completed" ? "success" : e.status === "failed" ? "danger" : "info"}>{t(`status.${e.status}`)}</Badge>
            {e.status === "failed" && e.error ? <span className="text-xs text-danger">{t.has(`errors.${e.error}` as "errors.failed") ? t(`errors.${e.error}` as "errors.failed") : t("errors.failed")}</span> : null}
            {e.status === "completed" ? (
              <Button size="sm" icon={<FaDownload aria-hidden="true" />} onClick={() => downloadExport(e.id).catch((err) => toast("error", message(err)))}>
                {t("download")}
              </Button>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function ReportsPage() {
  const t = useTranslations("reports");
  const locale = useLocale() as Locale;
  const me = useMe();
  const digits = digitsFor(me.data, locale);
  const toast = useToast();
  const message = useRuntimeMessage();
  const perms = me.data?.permissions ?? [];
  const allowed = REPORT_TYPES.filter((r) => canRunReport(r, perms));
  const [type, setType] = useState<ReportType | "">("");
  const chosen = (type || allowed[0]) as ReportType | undefined;
  const kind = LOCALE_INFO[locale].calendar;
  const [today] = useState(() => todayIso());
  const [mode, setMode] = useState<Mode>("month");
  const [day, setDay] = useState(today);
  const nowCal = isoToCal(today, kind);
  const [month, setMonth] = useState({ y: nowCal.y, m: nowCal.m });
  const [from, setFrom] = useState(addDaysIso(today, -29));
  const [to, setTo] = useState(today);
  const requestExport = useRequestExport();

  const months = useMemo(() => Array.from({ length: 13 }, (_, i) => shiftMonth(nowCal.y, nowCal.m, -i)), [nowCal.y, nowCal.m]);
  const range = useMemo(() => {
    if (mode === "day") return { from: day, to: day };
    if (mode === "month") {
      const start = calToIso({ y: month.y, m: month.m, d: 1 }, kind);
      const end = calToIso({ y: month.y, m: month.m, d: monthLength(month.y, month.m, kind) }, kind);
      return { from: start, to: end > today ? today : end };
    }
    return from <= to ? { from, to } : { from: to, to: from };
  }, [mode, day, month, from, to, kind, today]);

  const report = useReport(chosen ? { type: chosen, ...range, locale } : null);

  const exportAs = async (format: "pdf" | "xlsx") => {
    if (!chosen) return;
    try {
      await requestExport.mutateAsync({ type: chosen, format, ...range, locale });
      toast("success", t("exportQueued"));
    } catch (err) {
      toast("error", message(err));
    }
  };

  if (me.isPending) return <LoadingBlock rows={4} />;
  if (!allowed.length || !chosen) {
    return (
      <Card>
        <EmptyState title={t("noAccess")} />
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <PageHeader
        title={t("title")}
        description={t("intro")}
        actions={
          <>
            <Button icon={<FaFilePdf aria-hidden="true" />} onClick={() => exportAs("pdf")} loading={requestExport.isPending}>
              {t("exportPdf")}
            </Button>
            <Button icon={<FaFileExcel aria-hidden="true" />} onClick={() => exportAs("xlsx")} loading={requestExport.isPending}>
              {t("exportExcel")}
            </Button>
          </>
        }
      />

      {/* One row of filters above everything they scope. */}
      <Card>
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <Label htmlFor="rp-type">{t("report")}</Label>
            <Select id="rp-type" value={chosen} onChange={(e) => setType(e.target.value as ReportType)}>
              {allowed.map((r) => (
                <option key={r} value={r}>
                  {t(`types.${r}`)}
                </option>
              ))}
            </Select>
          </div>
          {chosen === "outstanding" ? (
            <p className="pb-3 text-sm text-muted">{t("asOfToday")}</p>
          ) : (
            <>
              <div>
                <span className="mb-1.5 block text-sm font-medium">{t("period")}</span>
                <Tabs
                  label={t("period")}
                  value={mode}
                  onChange={setMode}
                  tabs={[
                    { key: "day", label: t("modes.day") },
                    { key: "month", label: t("modes.month") },
                    { key: "range", label: t("modes.range") },
                  ]}
                />
              </div>
              {mode === "day" ? (
                <div className="min-w-48">
                  <Label htmlFor="rp-day">{t("day")}</Label>
                  <CalendarPicker id="rp-day" value={day} onChange={(d) => setDay(d || today)} maxDaysAhead={0} minDaysBack={400} />
                </div>
              ) : mode === "month" ? (
                <div>
                  <Label htmlFor="rp-month">{t("month")}</Label>
                  <Select id="rp-month" value={`${month.y}-${month.m}`} onChange={(e) => { const [y, m] = e.target.value.split("-").map(Number); setMonth({ y: y!, m: m! }); }}>
                    {months.map((mm) => (
                      <option key={`${mm.y}-${mm.m}`} value={`${mm.y}-${mm.m}`}>
                        {monthLabel(mm.y, mm.m, locale, digits)}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : (
                <>
                  <div className="min-w-48">
                    <Label htmlFor="rp-from">{t("from")}</Label>
                    <CalendarPicker id="rp-from" value={from} onChange={(d) => setFrom(d || today)} maxDaysAhead={0} minDaysBack={400} />
                  </div>
                  <div className="min-w-48">
                    <Label htmlFor="rp-to">{t("to")}</Label>
                    <CalendarPicker id="rp-to" value={to} onChange={(d) => setTo(d || today)} maxDaysAhead={0} minDaysBack={400} />
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </Card>

      <Card className={report.isFetching && report.data ? "opacity-70 transition-opacity" : ""}>
        {report.isPending ? (
          <LoadingBlock rows={8} />
        ) : report.isError ? (
          <ErrorState error={report.error} onRetry={() => report.refetch()} />
        ) : (
          <ReportView doc={report.data} digits={digits} />
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-semibold">{t("exports")}</h2>
        <p className="mb-3 text-sm text-muted">{t("exportsHelp")}</p>
        <Exports />
      </Card>
    </div>
  );
}
