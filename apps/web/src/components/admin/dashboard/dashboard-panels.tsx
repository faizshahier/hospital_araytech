"use client";

import { motion } from "framer-motion";
import { useLocale, useTranslations } from "next-intl";
import type { IconType } from "react-icons";
import {
  FaArrowRight,
  FaCalendarCheck,
  FaChartLine,
  FaClipboardList,
  FaHandHoldingDollar,
  FaHospitalUser,
  FaInbox,
  FaReceipt,
  FaScaleBalanced,
  FaStethoscope,
  FaWallet,
} from "react-icons/fa6";
import { formatDigits, formatMoney, type Locale } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import { useMe } from "@/lib/api/auth";
import { useDashboard } from "@/lib/api/reports";
import { dateTimeLabel, dayLabel, digitsFor } from "@/lib/format";
import { Chart } from "../charts/chart";
import { ErrorState, Skeleton } from "../ui/states";
import { Count, Gauge, KpiTile, MiniBars, MiniRing, Spark, type TileTone } from "./kpi";

const TONES: TileTone[] = ["sky", "mint", "lemon", "coral"];
const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

interface Kpi {
  id: string;
  icon: IconType;
  label: string;
  value: React.ReactNode;
  sub?: string;
  visual?: React.ReactNode;
  href?: string;
  more?: string;
}

/** A panel that lands in reading order: up, a touch of scale, settle. */
function Land({ i, className = "", label, children }: { i: number; className?: string; label?: string; children: React.ReactNode }) {
  return (
    <motion.section
      aria-labelledby={label}
      className={className}
      initial={{ opacity: 0, y: 26, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.9, ease: EASE, delay: 0.05 + i * 0.07 }}
    >
      {children}
    </motion.section>
  );
}

/** Live numbers on the home screen; the API only sends the cards this user may see. */
export function DashboardPanels() {
  const t = useTranslations("dashboard");
  const ta = useTranslations("activity");
  const tStatus = useTranslations("appointments.status");
  const locale = useLocale() as Locale;
  const me = useMe();
  const digits = digitsFor(me.data, locale);
  const dash = useDashboard(locale);
  const rtl = locale !== "en";
  const perms = new Set(me.data?.permissions ?? []);
  const num = (n: number) => formatDigits(new Intl.NumberFormat("en-US").format(Math.round(n)), digits);
  const pct = (n: number) => formatDigits(`${Math.round(n)}%`, digits);
  const money = (n: number) => formatMoney(n.toFixed(2), locale, { digits });
  const short = (n: number) => formatMoney(n.toFixed(2), locale, { digits, withCurrency: false }).replace(/[.٫]00$/, "");

  if (dash.isPending) {
    return (
      <div className="grid grid-cols-2 gap-4 max-sm:gap-2.5 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[150px] rounded-[22px]" />
        ))}
      </div>
    );
  }
  if (dash.isError) return <ErrorState error={dash.error} onRetry={() => dash.refetch()} />;
  const d = dash.data;
  const c = d.cards;
  const appt = c.appointmentsToday;
  const apptSub = appt
    ? (["completed", "checked_in", "no_show"] as const)
        .filter((s) => appt.byStatus[s])
        .map((s) => `${tStatus(s)} ${num(appt.byStatus[s] ?? 0)}`)
        .join(" · ")
    : undefined;
  const todayIdx = d.appointments14?.findIndex((p) => p.date === d.today) ?? -1;
  const apptBars = d.appointments14 && todayIdx >= 2 ? d.appointments14.slice(todayIdx - 2, todayIdx + 1).map((p) => p.count) : undefined;
  const receivedLine = d.money30?.slice(-8).map((p) => Number(p.received));
  const expensesLine = d.money30?.slice(-8).map((p) => Number(p.expenses));
  const done = appt ? (appt.byStatus.completed ?? 0) + (appt.byStatus.checked_in ?? 0) : 0;

  const kpis: Kpi[] = [];
  if (appt)
    kpis.push({
      id: "appt",
      icon: FaCalendarCheck,
      label: t("appointmentsToday"),
      value: <Count value={appt.total} format={num} />,
      sub: apptSub || undefined,
      visual: apptBars ? <MiniBars values={apptBars} /> : undefined,
      href: "/admin/appointments",
      more: t("seeAppointments"),
    });
  if (c.receivedToday !== undefined)
    kpis.push({
      id: "received",
      icon: FaHandHoldingDollar,
      label: t("receivedToday"),
      value: <Count value={Number(c.receivedToday)} format={money} />,
      visual: receivedLine ? <Spark values={receivedLine} /> : undefined,
      href: "/admin/billing",
      more: t("seeBilling"),
    });
  if (c.visitsToday !== undefined)
    kpis.push({
      id: "visits",
      icon: FaStethoscope,
      label: t("visitsToday"),
      value: <Count value={c.visitsToday} format={num} />,
      visual: appt && appt.total ? <MiniRing share={c.visitsToday / appt.total} text={pct((c.visitsToday / appt.total) * 100)} /> : undefined,
      href: perms.has("medical.read") ? "/admin/medical" : undefined,
      more: t("seeMedical"),
    });
  if (c.patientsTotal !== undefined)
    kpis.push({
      id: "patients",
      icon: FaHospitalUser,
      label: t("patientsTotal"),
      value: <Count value={c.patientsTotal} format={num} />,
      sub: t("newThisMonth", { count: num(c.patientsNewThisMonth ?? 0), month: d.monthLabel }),
      href: "/admin/patients",
      more: t("seePatients"),
    });
  if (c.pendingRequests !== undefined)
    kpis.push({ id: "pending", icon: FaInbox, label: t("pendingRequests"), value: <Count value={c.pendingRequests} format={num} />, href: "/admin/appointments", more: t("seeAppointments") });
  if (c.receivedThisMonth !== undefined)
    kpis.push({ id: "month", icon: FaChartLine, label: t("receivedThisMonth", { month: d.monthLabel }), value: <Count value={Number(c.receivedThisMonth)} format={money} /> });
  if (c.expensesThisMonth !== undefined)
    kpis.push({
      id: "expenses",
      icon: FaWallet,
      label: t("expensesThisMonth", { month: d.monthLabel }),
      value: <Count value={Number(c.expensesThisMonth)} format={money} />,
      visual: expensesLine ? <Spark values={expensesLine} /> : undefined,
    });
  if (c.netThisMonth !== undefined)
    kpis.push({ id: "net", icon: FaScaleBalanced, label: t("netThisMonth", { month: d.monthLabel }), value: <Count value={Number(c.netThisMonth)} format={money} />, href: "/admin/reports", more: t("seeReports") });
  if (c.outstanding !== undefined)
    kpis.push({ id: "outstanding", icon: FaReceipt, label: t("outstanding"), value: <Count value={Number(c.outstanding)} format={money} />, href: "/admin/billing", more: t("seeBilling") });

  const top = kpis.slice(0, 4);
  const rest = kpis.slice(4);
  const hasGauge = !!appt;
  const dayX = (date: string) => dayLabel(date, locale, digits).split(" ").slice(0, 2).join(" ");

  return (
    <div className="flex flex-col gap-4 max-sm:gap-3">
      {top.length ? (
        <section aria-label={t("keyFigures")} className={`grid grid-cols-2 gap-4 max-sm:gap-2.5 ${top.length >= 4 ? "xl:grid-cols-4" : top.length === 3 ? "xl:grid-cols-3" : ""}`}>
          {top.map((k, i) => (
            <KpiTile key={k.id} i={i} tone={TONES[i % 4]!} {...k} />
          ))}
        </section>
      ) : null}
      {rest.length ? (
        <section aria-label={t("moreFigures")} className={`grid grid-cols-2 gap-4 max-sm:gap-2.5 ${rest.length === 5 ? "xl:grid-cols-5" : rest.length === 3 ? "xl:grid-cols-3" : "xl:grid-cols-4"}`}>
          {rest.map((k, i) => (
            <KpiTile key={k.id} i={i + 4} tone="glass" {...k} />
          ))}
        </section>
      ) : null}

      <div className="grid grid-cols-12 gap-4 max-sm:gap-3">
        {hasGauge && appt ? (
          <Land i={1} label="dash-progress" className="tile-ink col-span-12 flex flex-col rounded-[22px] p-5 max-sm:p-4 md:col-span-6 xl:col-span-4">
            <h2 id="dash-progress" className="mb-3.5 text-[15px] font-semibold">
              {t("progress")}
            </h2>
            <Gauge
              value={appt.total ? (done / appt.total) * 100 : 0}
              label={appt.total ? t("progressSeen", { done: num(done), total: num(appt.total) }) : t("progressEmpty")}
              center={appt.total ? pct((done / appt.total) * 100) : num(0)}
              sub={appt.total ? t("progressSeen", { done: num(done), total: num(appt.total) }) : t("progressEmpty")}
            />
            <p className="mt-4 text-[12.5px] text-muted">{t("progressNote")}</p>
            <Link
              href="/admin/appointments"
              className="mt-auto inline-flex items-center gap-1.5 self-start pt-3.5 text-[12.5px] font-semibold underline decoration-border-strong underline-offset-[3px] hover:decoration-current"
            >
              {t("seeAppointments")} <FaArrowRight aria-hidden="true" className="text-[10px] rtl:-scale-x-100" />
            </Link>
          </Land>
        ) : null}

        {d.money30 ? (
          <Land i={2} label="dash-money" className={`glass col-span-12 rounded-[22px] p-5 max-sm:p-4 ${hasGauge ? "md:col-span-6 xl:col-span-8" : "xl:col-span-6"}`}>
            <h2 id="dash-money" className="mb-3 text-[15px] font-semibold">
              {t("money30")}
            </h2>
            <Chart
              title={t("money30")}
              kind="bars"
              rtl={rtl}
              xLabel={t("date")}
              series={[
                { key: "received", label: t("received") },
                { key: "expenses", label: t("expenses") },
              ]}
              points={d.money30.map((p) => ({ x: dayX(p.date), values: { received: Number(p.received), expenses: Number(p.expenses) } }))}
              format={short}
              showTable={false}
              tableLabel={t("showTable")}
            />
          </Land>
        ) : null}

        {d.appointments14 ? (
          <Land i={3} label="dash-appt" className={`glass col-span-12 rounded-[22px] p-5 max-sm:p-4 ${d.money30 && !hasGauge ? "xl:col-span-6" : "xl:col-span-7"}`}>
            <h2 id="dash-appt" className="mb-3 text-[15px] font-semibold">
              {t("appointments14")}
            </h2>
            <Chart
              title={t("appointments14")}
              kind="bars"
              rtl={rtl}
              xLabel={t("date")}
              series={[{ key: "count", label: t("appointments") }]}
              points={d.appointments14.map((p) => ({ x: dayX(p.date) + (p.date === d.today ? " •" : ""), values: { count: p.count } }))}
              format={(n) => num(n)}
              showTable={false}
              tableLabel={t("showTable")}
            />
          </Land>
        ) : null}

        <Land i={4} label="dash-recent" className={`glass col-span-12 rounded-[22px] p-5 max-sm:p-4 ${d.appointments14 && !(d.money30 && !hasGauge) ? "xl:col-span-5" : ""}`}>
          <h2 id="dash-recent" className="mb-3 flex items-center gap-2 text-[15px] font-semibold">
            <FaClipboardList aria-hidden="true" className="text-muted" /> {d.recentScope === "clinic" ? t("recentClinic") : t("recentMine")}
          </h2>
          {!d.recent.length ? (
            <p className="text-sm text-muted">{t("noActivity")}</p>
          ) : (
            <ul className="divide-y divide-border">
              {d.recent.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[13.5px]">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-accent" />
                    <span>
                      {ta.has(r.action as "auth.login") ? ta(r.action as "auth.login") : r.action}
                      {r.actor && d.recentScope === "clinic" ? <span className="text-muted"> · {r.actor}</span> : null}
                    </span>
                  </span>
                  <time className="text-xs text-muted" dateTime={r.at}>
                    {dateTimeLabel(r.at, locale, digits)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </Land>
      </div>
    </div>
  );
}
