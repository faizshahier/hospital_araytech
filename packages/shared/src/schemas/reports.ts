import { z } from "zod";
import type { Locale } from "../locales";
import { PERMISSIONS } from "../permissions";
import { localeSchema } from "./common";
import { isoDateSchema } from "./public";

// ───────────── Report types and who may run them ─────────────

export const REPORT_TYPES = ["summary", "revenue", "expenses", "outstanding", "patients", "appointments", "treatments"] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

/** Financial reports need reports.financial, clinical/operational ones reports.operational; "summary" shows the parts you may see. */
export const REPORT_ACCESS: Record<ReportType, "financial" | "operational" | "either"> = {
  summary: "either",
  revenue: "financial",
  expenses: "financial",
  outstanding: "financial",
  patients: "operational",
  appointments: "operational",
  treatments: "operational",
};

export function canRunReport(type: ReportType, permissions: ReadonlySet<string> | readonly string[]): boolean {
  const has = (p: string) => (permissions instanceof Set ? permissions.has(p) : (permissions as readonly string[]).includes(p));
  const fin = has(PERMISSIONS.REPORTS_FINANCIAL);
  const op = has(PERMISSIONS.REPORTS_OPERATIONAL);
  const need = REPORT_ACCESS[type];
  return need === "either" ? fin || op : need === "financial" ? fin : op;
}

export const MAX_REPORT_DAYS = 400;

const range = {
  from: isoDateSchema,
  to: isoDateSchema,
  /** The language of the labels (the UI language, not the browser setting). */
  locale: localeSchema.optional(),
};
const checkRange = (v: { from: string; to: string }, ctx: z.RefinementCtx) => {
  if (v.from > v.to) ctx.addIssue({ code: "custom", path: ["to"], message: "validation.range_invalid" });
  const days = (Date.parse(v.to) - Date.parse(v.from)) / 86_400_000;
  if (days > MAX_REPORT_DAYS) ctx.addIssue({ code: "custom", path: ["to"], message: "validation.range_too_long" });
};

export const reportQuerySchema = z.object({ type: z.enum(REPORT_TYPES), ...range }).superRefine(checkRange);
export type ReportQuery = z.output<typeof reportQuerySchema>;

export const EXPORT_FORMATS = ["pdf", "xlsx"] as const;
export const exportRequestSchema = z.object({ type: z.enum(REPORT_TYPES), format: z.enum(EXPORT_FORMATS), ...range }).superRefine(checkRange);
export type ExportRequestInput = z.input<typeof exportRequestSchema>;

// ───────────── The report document (rendered the same on screen, in Excel and in PDF) ─────────────

/** money = decimal string "1250.00"; count = integer; percent = 0–100 number; text = already translated. */
export type CellKind = "text" | "money" | "count" | "percent";
export type Cell = string | number | null;

export interface ReportColumn {
  key: string;
  label: string;
  kind: CellKind;
}

export interface ReportTable {
  id: string;
  title: string;
  columns: ReportColumn[];
  rows: Record<string, Cell>[];
  totals?: Record<string, Cell>;
  note?: string;
}

export interface ReportKpi {
  id: string;
  label: string;
  value: Cell;
  kind: CellKind;
}

/** A chart drawn from one table: x = a text column, series = numeric columns. */
export interface ReportChart {
  id: string;
  title: string;
  tableId: string;
  kind: "bars" | "line";
  x: string;
  series: string[];
}

export interface ReportDocument {
  type: ReportType;
  title: string;
  period: string;
  from: string;
  to: string;
  generatedAt: string;
  generatedBy: string;
  clinicName: string;
  currency: string;
  locale: Locale;
  kpis: ReportKpi[];
  tables: ReportTable[];
  charts: ReportChart[];
}

export interface ExportView {
  id: string;
  type: ReportType;
  format: "pdf" | "xlsx";
  from: string;
  to: string;
  status: "queued" | "running" | "completed" | "failed";
  error: string | null;
  createdAt: string;
  completedAt: string | null;
  requestedBy: string | null;
}

// ───────────── Dashboard ─────────────

export interface DashboardView {
  today: string;
  monthLabel: string;
  currency: string;
  cards: {
    patientsTotal?: number;
    patientsNewThisMonth?: number;
    appointmentsToday?: { total: number; byStatus: Record<string, number> };
    pendingRequests?: number;
    visitsToday?: number;
    receivedToday?: string;
    receivedThisMonth?: string;
    expensesThisMonth?: string;
    netThisMonth?: string;
    outstanding?: string;
  };
  money30?: { date: string; received: string; expenses: string }[];
  appointments14?: { date: string; count: number }[];
  recent: { id: string; action: string; at: string; actor: string | null; entityType: string | null }[];
  recentScope: "clinic" | "mine";
}
