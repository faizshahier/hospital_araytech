import { HttpStatus, Injectable } from "@nestjs/common";
import {
  CLINIC_TIME_ZONE,
  LOCALE_INFO,
  PERMISSIONS,
  canRunReport,
  formatDate,
  formatMonthYear,
  fromZonedWallTime,
  gregorianToJalali,
  medicineLabel,
  minorToMoney,
  moneyToMinor,
  normalizeMoney,
  reportLabels,
  type DigitStyle,
  type DosageForm,
  type Locale,
  type ReportChart,
  type ReportDocument,
  type ReportKpi,
  type ReportLabels,
  type ReportQuery,
  type ReportTable,
} from "@arya-hms/shared";
import { AppError } from "../common/app-error";
import { PrismaService } from "../prisma/prisma.service";

/** Who a report is built for (a signed-in user, or the requester of a background export). */
export interface ReportActor {
  clinicId: string;
  fullName: string;
  permissions: ReadonlySet<string>;
  digitStyle: DigitStyle;
}

const TZ = CLINIC_TIME_ZONE;
const m = (v: string | null | undefined) => moneyToMinor(normalizeMoney(v ?? "0") ?? "0");
const money = (minor: bigint) => minorToMoney(minor);
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

function dayStart(iso: string): Date {
  const [y, mo, d] = iso.split("-").map(Number) as [number, number, number];
  return fromZonedWallTime({ year: y, month: mo, day: d });
}
function addDays(iso: string, n: number): string {
  const [y, mo, d] = iso.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, mo - 1, d + n)).toISOString().slice(0, 10);
}
function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

interface Ctx {
  clinicId: string;
  from: string;
  to: string;
  start: Date;
  end: Date;
  locale: Locale;
  L: ReportLabels;
  digits: DigitStyle;
  /** Day buckets for short periods, months (Solar Hijri in fa/ps) for long ones. */
  bucket: (day: string) => string;
  buckets: string[];
  bucketLabel: (key: string) => string;
  fin: boolean;
  op: boolean;
}

/** Sum per-day values into the report's period buckets. */
function intoBuckets<T extends Record<string, bigint | number>>(ctx: Ctx, perDay: Map<string, T>, zero: () => T): Map<string, T> {
  const out = new Map<string, T>(ctx.buckets.map((b) => [b, zero()]));
  for (const [day, v] of perDay) {
    const key = ctx.bucket(day);
    const acc = out.get(key);
    if (!acc) continue;
    // Values of one key are all bigint (money) or all number (counts).
    for (const k of Object.keys(v)) (acc as Record<string, unknown>)[k] = ((acc as Record<string, bigint>)[k]! + (v as Record<string, bigint>)[k]!) as unknown;
  }
  return out;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private ctx(q: ReportQuery, actor: ReportActor, locale: Locale): Ctx {
    const days = daysBetween(q.from, q.to);
    const byMonth = days.length > 62;
    const persian = LOCALE_INFO[locale].calendar === "persian";
    const monthKey = (day: string) => {
      const [y, mo, d] = day.split("-").map(Number) as [number, number, number];
      if (!persian) return day.slice(0, 7);
      const j = gregorianToJalali(y, mo, d);
      return `${j.jy}-${String(j.jm).padStart(2, "0")}`;
    };
    const firstDayOfKey = new Map<string, string>();
    for (const d of days) {
      const k = byMonth ? monthKey(d) : d;
      if (!firstDayOfKey.has(k)) firstDayOfKey.set(k, d);
    }
    return {
      clinicId: actor.clinicId,
      from: q.from,
      to: q.to,
      start: dayStart(q.from),
      end: dayStart(addDays(q.to, 1)),
      locale,
      L: reportLabels(locale),
      digits: actor.digitStyle,
      bucket: byMonth ? monthKey : (d) => d,
      buckets: [...firstDayOfKey.keys()],
      bucketLabel: (key) => {
        const first = firstDayOfKey.get(key) ?? key;
        const date = new Date(dayStart(first).getTime() + 12 * 3600_000);
        return byMonth ? formatMonthYear(date, locale, actor.digitStyle) : formatDate(date, locale, { digits: actor.digitStyle });
      },
      fin: actor.permissions.has(PERMISSIONS.REPORTS_FINANCIAL),
      op: actor.permissions.has(PERMISSIONS.REPORTS_OPERATIONAL),
    };
  }

  /** Build a report. Every query names the clinic explicitly, so this also runs in the background worker. */
  async run(q: ReportQuery, actor: ReportActor, locale: Locale): Promise<ReportDocument> {
    if (!canRunReport(q.type, actor.permissions)) throw AppError.forbidden();
    const ctx = this.ctx(q, actor, locale);
    const parts = { kpis: [] as ReportKpi[], tables: [] as ReportTable[], charts: [] as ReportChart[] };
    switch (q.type) {
      case "summary":
        if (ctx.fin) await this.financialSummary(ctx, parts, false);
        if (ctx.op) await this.operationalSummary(ctx, parts);
        break;
      case "revenue":
        await this.financialSummary(ctx, parts, true);
        break;
      case "expenses":
        await this.expenses(ctx, parts);
        break;
      case "outstanding":
        await this.outstanding(ctx, parts);
        break;
      case "patients":
        await this.patients(ctx, parts);
        break;
      case "appointments":
        await this.appointments(ctx, parts);
        break;
      case "treatments":
        await this.treatments(ctx, parts);
        break;
    }
    const clinic = await this.prisma.base.clinic.findUnique({ where: { id: actor.clinicId }, select: { name: true, currency: true } });
    if (!clinic) throw new AppError("NOT_FOUND", HttpStatus.NOT_FOUND);
    const fmt = (iso: string) => formatDate(new Date(dayStart(iso).getTime() + 12 * 3600_000), locale, { style: "long", digits: actor.digitStyle });
    return {
      type: q.type,
      title: ctx.L.title[q.type],
      period: q.type === "outstanding" ? formatDate(new Date(), locale, { style: "long", digits: actor.digitStyle }) : q.from === q.to ? fmt(q.from) : `${fmt(q.from)} – ${fmt(q.to)}`,
      from: q.from,
      to: q.to,
      generatedAt: new Date().toISOString(),
      generatedBy: actor.fullName,
      clinicName: clinic.name,
      currency: clinic.currency,
      locale,
      ...parts,
    };
  }

  // ───────────── Money ─────────────

  private async ledgerPerDay(ctx: Ctx) {
    const rows = await this.prisma.base.$queryRaw<{ d: string; kind: string; s: string }[]>`
      SELECT (occurred_at AT TIME ZONE ${TZ})::date::text AS d, kind::text AS kind, SUM(amount)::text AS s
      FROM financial_transactions
      WHERE clinic_id = ${ctx.clinicId}::uuid AND occurred_at >= ${ctx.start} AND occurred_at < ${ctx.end}
      GROUP BY 1, 2`;
    const perDay = new Map<string, { received: bigint; refunds: bigint; expenses: bigint }>();
    const totals = { payment: 0n, payment_reversal: 0n, refund: 0n, expense: 0n, expense_reversal: 0n } as Record<string, bigint>;
    for (const r of rows) {
      const v = perDay.get(r.d) ?? { received: 0n, refunds: 0n, expenses: 0n };
      const a = m(r.s);
      totals[r.kind] = (totals[r.kind] ?? 0n) + a;
      if (r.kind === "payment") v.received += a;
      else if (r.kind === "refund" || r.kind === "payment_reversal") v.refunds += a;
      else if (r.kind === "expense") v.expenses += a;
      else if (r.kind === "expense_reversal") v.expenses -= a;
      perDay.set(r.d, v);
    }
    return { perDay, totals };
  }

  private async invoicedPerDay(ctx: Ctx) {
    const rows = await this.prisma.base.$queryRaw<{ d: string; total: string; discount: string }[]>`
      SELECT (issued_at AT TIME ZONE ${TZ})::date::text AS d, SUM(total)::text AS total, SUM(discount)::text AS discount
      FROM invoices
      WHERE clinic_id = ${ctx.clinicId}::uuid AND status NOT IN ('void', 'draft') AND issued_at >= ${ctx.start} AND issued_at < ${ctx.end}
      GROUP BY 1`;
    return new Map(rows.map((r) => [r.d, { invoiced: m(r.total), discount: m(r.discount) }]));
  }

  private async byMethod(ctx: Ctx): Promise<ReportTable> {
    const rows = await this.prisma.base.$queryRaw<{ name: Record<string, string>; key: string; n: bigint; s: string }[]>`
      SELECT pm.name, pm.key, COUNT(*) AS n, SUM(p.amount)::text AS s
      FROM payments p JOIN payment_methods pm ON pm.id = p.payment_method_id
      WHERE p.clinic_id = ${ctx.clinicId}::uuid AND p.status = 'completed' AND p.received_at >= ${ctx.start} AND p.received_at < ${ctx.end}
      GROUP BY pm.id, pm.name, pm.key ORDER BY SUM(p.amount) DESC`;
    const total = rows.reduce((a, r) => a + m(r.s), 0n);
    return {
      id: "byMethod",
      title: ctx.L.table.byMethod,
      columns: [
        { key: "method", label: ctx.L.col.method, kind: "text" },
        { key: "count", label: ctx.L.col.count, kind: "count" },
        { key: "amount", label: ctx.L.col.amount, kind: "money" },
        { key: "share", label: ctx.L.col.share, kind: "percent" },
      ],
      rows: rows.map((r) => ({
        method: r.name[ctx.locale] ?? r.name.en ?? r.key,
        count: Number(r.n),
        amount: money(m(r.s)),
        share: total > 0n ? pct(Number(m(r.s)), Number(total)) : 0,
      })),
      totals: { method: ctx.L.value.total, count: rows.reduce((a, r) => a + Number(r.n), 0), amount: money(total), share: total > 0n ? 100 : 0 },
    };
  }

  private async financialSummary(ctx: Ctx, out: { kpis: ReportKpi[]; tables: ReportTable[]; charts: ReportChart[] }, detailed: boolean) {
    const { perDay, totals } = await this.ledgerPerDay(ctx);
    const invoiced = await this.invoicedPerDay(ctx);
    const outstanding = await this.prisma.base.$queryRaw<{ s: string | null; n: bigint }[]>`
      SELECT SUM(balance)::text AS s, COUNT(*) AS n FROM v_patient_balances WHERE clinic_id = ${ctx.clinicId}::uuid AND balance > 0`;
    const expenses = (totals.expense ?? 0n) - (totals.expense_reversal ?? 0n);
    const refunds = (totals.refund ?? 0n) + (totals.payment_reversal ?? 0n);
    const invoicedTotal = [...invoiced.values()].reduce((a, v) => a + v.invoiced, 0n);
    const discounts = [...invoiced.values()].reduce((a, v) => a + v.discount, 0n);
    const received = totals.payment ?? 0n;
    const L = ctx.L;
    out.kpis.push(
      { id: "received", label: L.kpi.received, value: money(received), kind: "money" },
      { id: "refunds", label: L.kpi.refunds, value: money(totals.refund ?? 0n), kind: "money" },
      { id: "reversals", label: L.kpi.reversals, value: money(totals.payment_reversal ?? 0n), kind: "money" },
      { id: "expenses", label: L.kpi.expenses, value: money(expenses), kind: "money" },
      { id: "net", label: L.kpi.net, value: money(received - refunds - expenses), kind: "money" },
      { id: "invoiced", label: L.kpi.invoiced, value: money(invoicedTotal), kind: "money" },
      ...(detailed ? [{ id: "discounts", label: L.kpi.discounts, value: money(discounts), kind: "money" as const }] : []),
      { id: "outstanding", label: L.kpi.outstanding, value: money(m(outstanding[0]?.s)), kind: "money" },
    );

    const merged = new Map<string, { received: bigint; refunds: bigint; expenses: bigint; invoiced: bigint }>();
    for (const d of new Set([...perDay.keys(), ...invoiced.keys()])) {
      const a = perDay.get(d) ?? { received: 0n, refunds: 0n, expenses: 0n };
      merged.set(d, { ...a, invoiced: invoiced.get(d)?.invoiced ?? 0n });
    }
    const buckets = intoBuckets(ctx, merged, () => ({ received: 0n, refunds: 0n, expenses: 0n, invoiced: 0n }));
    const sum = { received: 0n, refunds: 0n, expenses: 0n, invoiced: 0n };
    const rows = [...buckets].map(([k, v]) => {
      sum.received += v.received;
      sum.refunds += v.refunds;
      sum.expenses += v.expenses;
      sum.invoiced += v.invoiced;
      return {
        period: ctx.bucketLabel(k),
        invoiced: money(v.invoiced),
        received: money(v.received),
        refunds: money(v.refunds),
        expenses: money(v.expenses),
        net: money(v.received - v.refunds - v.expenses),
      };
    });
    const cols = [
      { key: "period", label: L.col.period, kind: "text" as const },
      ...(detailed ? [{ key: "invoiced", label: L.col.invoiced, kind: "money" as const }] : []),
      { key: "received", label: L.col.received, kind: "money" as const },
      { key: "refunds", label: L.col.refunds, kind: "money" as const },
      { key: "expenses", label: L.col.expenses, kind: "money" as const },
      { key: "net", label: L.col.net, kind: "money" as const },
    ];
    out.tables.push({
      id: "moneyByPeriod",
      title: L.table.moneyByPeriod,
      columns: cols,
      rows,
      totals: {
        period: L.value.total,
        invoiced: money(sum.invoiced),
        received: money(sum.received),
        refunds: money(sum.refunds),
        expenses: money(sum.expenses),
        net: money(sum.received - sum.refunds - sum.expenses),
      },
    });
    out.charts.push({ id: "money", title: L.chart.money, tableId: "moneyByPeriod", kind: "bars", x: "period", series: detailed ? ["invoiced", "received", "expenses"] : ["received", "expenses"] });
    out.tables.push(await this.byMethod(ctx));

    if (detailed) {
      const svc = await this.prisma.base.$queryRaw<{ name: string; qty: bigint; s: string }[]>`
        SELECT COALESCE(s.name, ii.description) AS name, SUM(ii.quantity)::bigint AS qty, SUM(ii.amount)::text AS s
        FROM invoice_items ii
        JOIN invoices i ON i.id = ii.invoice_id
        LEFT JOIN services s ON s.id = ii.service_id
        WHERE i.clinic_id = ${ctx.clinicId}::uuid AND i.status NOT IN ('void', 'draft') AND i.issued_at >= ${ctx.start} AND i.issued_at < ${ctx.end}
        GROUP BY 1 ORDER BY SUM(ii.amount) DESC LIMIT 100`;
      const total = svc.reduce((a, r) => a + m(r.s), 0n);
      out.tables.push({
        id: "byService",
        title: L.table.byService,
        note: L.kpi.discounts + ": " + money(discounts),
        columns: [
          { key: "service", label: L.col.service, kind: "text" },
          { key: "quantity", label: L.col.quantity, kind: "count" },
          { key: "amount", label: L.col.amount, kind: "money" },
          { key: "share", label: L.col.share, kind: "percent" },
        ],
        rows: svc.map((r) => ({ service: r.name, quantity: Number(r.qty), amount: money(m(r.s)), share: total > 0n ? pct(Number(m(r.s)), Number(total)) : 0 })),
        totals: { service: L.value.total, quantity: svc.reduce((a, r) => a + Number(r.qty), 0), amount: money(total), share: total > 0n ? 100 : 0 },
      });
    }
  }

  private async expenses(ctx: Ctx, out: { kpis: ReportKpi[]; tables: ReportTable[]; charts: ReportChart[] }) {
    const L = ctx.L;
    const [byCat, perDayRows, list] = await Promise.all([
      this.prisma.base.$queryRaw<{ name: Record<string, string>; key: string; n: bigint; s: string }[]>`
        SELECT ec.name, ec.key, COUNT(*) AS n, SUM(e.amount)::text AS s
        FROM clinic_expenses e JOIN expense_categories ec ON ec.id = e.category_id
        WHERE e.clinic_id = ${ctx.clinicId}::uuid AND e.status = 'recorded' AND e.spent_at >= ${ctx.start} AND e.spent_at < ${ctx.end}
        GROUP BY ec.id, ec.name, ec.key ORDER BY SUM(e.amount) DESC`,
      this.prisma.base.$queryRaw<{ d: string; s: string }[]>`
        SELECT (spent_at AT TIME ZONE ${TZ})::date::text AS d, SUM(amount)::text AS s
        FROM clinic_expenses WHERE clinic_id = ${ctx.clinicId}::uuid AND status = 'recorded' AND spent_at >= ${ctx.start} AND spent_at < ${ctx.end}
        GROUP BY 1`,
      this.prisma.base.$queryRaw<{ spent_at: Date; name: Record<string, string>; description: string; vendor: string | null; amount: string }[]>`
        SELECT e.spent_at, ec.name, e.description, e.vendor, e.amount::text AS amount
        FROM clinic_expenses e JOIN expense_categories ec ON ec.id = e.category_id
        WHERE e.clinic_id = ${ctx.clinicId}::uuid AND e.status = 'recorded' AND e.spent_at >= ${ctx.start} AND e.spent_at < ${ctx.end}
        ORDER BY e.spent_at LIMIT 2000`,
    ]);
    const total = byCat.reduce((a, r) => a + m(r.s), 0n);
    out.kpis.push(
      { id: "expenses", label: L.kpi.expenses, value: money(total), kind: "money" },
      { id: "count", label: L.col.count, value: byCat.reduce((a, r) => a + Number(r.n), 0), kind: "count" },
    );
    out.tables.push({
      id: "expensesByCategory",
      title: L.table.expensesByCategory,
      columns: [
        { key: "category", label: L.col.category, kind: "text" },
        { key: "count", label: L.col.count, kind: "count" },
        { key: "amount", label: L.col.amount, kind: "money" },
        { key: "share", label: L.col.share, kind: "percent" },
      ],
      rows: byCat.map((r) => ({ category: r.name[ctx.locale] ?? r.name.en ?? r.key, count: Number(r.n), amount: money(m(r.s)), share: total > 0n ? pct(Number(m(r.s)), Number(total)) : 0 })),
      totals: { category: L.value.total, count: byCat.reduce((a, r) => a + Number(r.n), 0), amount: money(total), share: total > 0n ? 100 : 0 },
    });
    const buckets = intoBuckets(ctx, new Map(perDayRows.map((r) => [r.d, { expenses: m(r.s) }])), () => ({ expenses: 0n }));
    out.tables.push({
      id: "expensesByPeriod",
      title: L.table.moneyByPeriod,
      columns: [
        { key: "period", label: L.col.period, kind: "text" },
        { key: "expenses", label: L.col.expenses, kind: "money" },
      ],
      rows: [...buckets].map(([k, v]) => ({ period: ctx.bucketLabel(k), expenses: money(v.expenses) })),
      totals: { period: L.value.total, expenses: money(total) },
    });
    out.charts.push({ id: "expenses", title: L.kpi.expenses, tableId: "expensesByPeriod", kind: "bars", x: "period", series: ["expenses"] });
    out.tables.push({
      id: "expenseList",
      title: L.table.expenseList,
      columns: [
        { key: "date", label: L.col.date, kind: "text" },
        { key: "category", label: L.col.category, kind: "text" },
        { key: "description", label: L.col.description, kind: "text" },
        { key: "vendor", label: L.col.vendor, kind: "text" },
        { key: "amount", label: L.col.amount, kind: "money" },
      ],
      rows: list.map((r) => ({
        date: formatDate(r.spent_at, ctx.locale, { digits: ctx.digits }),
        category: r.name[ctx.locale] ?? r.name.en ?? "",
        description: r.description,
        vendor: r.vendor ?? "",
        amount: money(m(r.amount)),
      })),
      totals: { date: L.value.total, amount: money(total) },
    });
  }

  private async outstanding(ctx: Ctx, out: { kpis: ReportKpi[]; tables: ReportTable[]; charts: ReportChart[] }) {
    const L = ctx.L;
    const [aging, owing] = await Promise.all([
      this.prisma.base.$queryRaw<{ bucket: string; n: bigint; s: string }[]>`
        SELECT CASE
                 WHEN now() - i.issued_at <= interval '30 days' THEN '0-30'
                 WHEN now() - i.issued_at <= interval '60 days' THEN '31-60'
                 WHEN now() - i.issued_at <= interval '90 days' THEN '61-90'
                 ELSE '90+' END AS bucket,
               COUNT(*) AS n, SUM(b.balance_due)::text AS s
        FROM v_invoice_balances b JOIN invoices i ON i.id = b.invoice_id
        WHERE b.clinic_id = ${ctx.clinicId}::uuid AND b.balance_due > 0 AND i.status IN ('issued', 'partially_paid')
        GROUP BY 1`,
      this.prisma.base.$queryRaw<{ patient_code: string; name_latin: string; name_local: string | null; phone: string | null; balance: string; oldest: Date | null; n: bigint }[]>`
        SELECT p.patient_code, p.name_latin, p.name_local, p.phone, b.balance::text AS balance,
               (SELECT MIN(i.issued_at) FROM invoices i WHERE i.patient_id = p.id AND i.status IN ('issued', 'partially_paid')) AS oldest,
               (SELECT COUNT(*) FROM invoices i WHERE i.patient_id = p.id AND i.status IN ('issued', 'partially_paid')) AS n
        FROM v_patient_balances b JOIN patients p ON p.id = b.patient_id
        WHERE b.clinic_id = ${ctx.clinicId}::uuid AND b.balance > 0
        ORDER BY b.balance DESC LIMIT 1000`,
    ]);
    const total = owing.reduce((a, r) => a + m(r.balance), 0n);
    out.kpis.push(
      { id: "outstanding", label: L.kpi.outstanding, value: money(total), kind: "money" },
      { id: "outstandingPatients", label: L.kpi.outstandingPatients, value: owing.length, kind: "count" },
    );
    const order = ["0-30", "31-60", "61-90", "90+"] as const;
    const byBucket = new Map(aging.map((r) => [r.bucket, r]));
    out.tables.push({
      id: "aging",
      title: L.table.aging,
      columns: [
        { key: "ageBucket", label: L.col.ageBucket, kind: "text" },
        { key: "invoices", label: L.col.invoices, kind: "count" },
        { key: "amount", label: L.col.amount, kind: "money" },
      ],
      rows: order.map((b) => ({ ageBucket: L.value.aging[b], invoices: Number(byBucket.get(b)?.n ?? 0), amount: money(m(byBucket.get(b)?.s)) })),
      totals: { ageBucket: L.value.total, invoices: aging.reduce((a, r) => a + Number(r.n), 0), amount: money(aging.reduce((a, r) => a + m(r.s), 0n)) },
    });
    out.charts.push({ id: "aging", title: L.table.aging, tableId: "aging", kind: "bars", x: "ageBucket", series: ["amount"] });
    out.tables.push({
      id: "owingPatients",
      title: L.table.owingPatients,
      columns: [
        { key: "patientCode", label: L.col.patientCode, kind: "text" },
        { key: "patient", label: L.col.patient, kind: "text" },
        { key: "phone", label: L.col.phone, kind: "text" },
        { key: "invoices", label: L.col.invoices, kind: "count" },
        { key: "oldestInvoice", label: L.col.oldestInvoice, kind: "text" },
        { key: "balance", label: L.col.balance, kind: "money" },
      ],
      rows: owing.map((r) => ({
        patientCode: r.patient_code,
        patient: ctx.locale !== "en" && r.name_local ? r.name_local : r.name_latin,
        phone: r.phone ?? "",
        invoices: Number(r.n),
        oldestInvoice: r.oldest ? formatDate(r.oldest, ctx.locale, { digits: ctx.digits }) : "",
        balance: money(m(r.balance)),
      })),
      totals: { patientCode: L.value.total, balance: money(total) },
    });
  }

  // ───────────── Operations ─────────────

  private async visitsPerDay(ctx: Ctx) {
    // First visit = the patient's earliest visit ever (not just in this period).
    return this.prisma.base.$queryRaw<{ d: string; visits: bigint; first: bigint }[]>`
      SELECT d, COUNT(*) AS visits, COUNT(*) FILTER (WHERE rn = 1) AS first FROM (
        SELECT (v.registered_at AT TIME ZONE ${TZ})::date::text AS d, v.registered_at,
               ROW_NUMBER() OVER (PARTITION BY v.patient_id ORDER BY v.registered_at) AS rn
        FROM patient_visits v WHERE v.clinic_id = ${ctx.clinicId}::uuid AND v.status <> 'cancelled'
      ) x WHERE x.registered_at >= ${ctx.start} AND x.registered_at < ${ctx.end}
      GROUP BY d`;
  }

  private async newPatientsPerDay(ctx: Ctx) {
    return this.prisma.base.$queryRaw<{ d: string; n: bigint }[]>`
      SELECT (created_at AT TIME ZONE ${TZ})::date::text AS d, COUNT(*) AS n FROM patients
      WHERE clinic_id = ${ctx.clinicId}::uuid AND deleted_at IS NULL AND created_at >= ${ctx.start} AND created_at < ${ctx.end}
      GROUP BY 1`;
  }

  private async appointmentStatus(ctx: Ctx) {
    return this.prisma.base.$queryRaw<{ status: string; n: bigint }[]>`
      SELECT status::text AS status, COUNT(*) AS n FROM appointments
      WHERE clinic_id = ${ctx.clinicId}::uuid AND deleted_at IS NULL AND starts_at >= ${ctx.start} AND starts_at < ${ctx.end}
      GROUP BY 1`;
  }

  private statusTable(ctx: Ctx, rows: { status: string; n: bigint }[]): ReportTable {
    const total = rows.reduce((a, r) => a + Number(r.n), 0);
    const order = ["scheduled", "confirmed", "checked_in", "completed", "no_show", "cancelled"] as const;
    const by = new Map(rows.map((r) => [r.status, Number(r.n)]));
    return {
      id: "appointmentsByStatus",
      title: ctx.L.table.appointmentsByStatus,
      columns: [
        { key: "status", label: ctx.L.col.status, kind: "text" },
        { key: "count", label: ctx.L.col.count, kind: "count" },
        { key: "share", label: ctx.L.col.share, kind: "percent" },
      ],
      rows: order.map((s) => ({ status: ctx.L.value.status[s], count: by.get(s) ?? 0, share: pct(by.get(s) ?? 0, total) })),
      totals: { status: ctx.L.value.total, count: total, share: total ? 100 : 0 },
    };
  }

  private appointmentKpis(ctx: Ctx, rows: { status: string; n: bigint }[]): ReportKpi[] {
    const by = new Map(rows.map((r) => [r.status, Number(r.n)]));
    const total = rows.reduce((a, r) => a + Number(r.n), 0);
    const done = by.get("completed") ?? 0;
    const noShow = by.get("no_show") ?? 0;
    return [
      { id: "appointments", label: ctx.L.kpi.appointments, value: total, kind: "count" },
      { id: "completed", label: ctx.L.kpi.completed, value: done, kind: "count" },
      { id: "noShows", label: ctx.L.kpi.noShows, value: noShow, kind: "count" },
      { id: "cancelled", label: ctx.L.kpi.cancelled, value: by.get("cancelled") ?? 0, kind: "count" },
      { id: "noShowRate", label: ctx.L.kpi.noShowRate, value: pct(noShow, done + noShow), kind: "percent" },
    ];
  }

  private async operationalSummary(ctx: Ctx, out: { kpis: ReportKpi[]; tables: ReportTable[]; charts: ReportChart[] }) {
    const L = ctx.L;
    const [visits, newPatients, status] = await Promise.all([this.visitsPerDay(ctx), this.newPatientsPerDay(ctx), this.appointmentStatus(ctx)]);
    const perDay = new Map<string, { visits: number; newPatients: number }>();
    for (const r of visits) perDay.set(r.d, { visits: Number(r.visits), newPatients: 0 });
    for (const r of newPatients) perDay.set(r.d, { visits: perDay.get(r.d)?.visits ?? 0, newPatients: Number(r.n) });
    const buckets = intoBuckets(ctx, perDay, () => ({ visits: 0, newPatients: 0 }));
    const totalVisits = visits.reduce((a, r) => a + Number(r.visits), 0);
    const totalNew = newPatients.reduce((a, r) => a + Number(r.n), 0);
    out.kpis.push(
      { id: "visits", label: L.kpi.visits, value: totalVisits, kind: "count" },
      { id: "newPatients", label: L.kpi.newPatients, value: totalNew, kind: "count" },
      ...this.appointmentKpis(ctx, status).filter((k) => k.id !== "cancelled"),
    );
    out.tables.push({
      id: "visitsByPeriod",
      title: L.table.visitsByPeriod,
      columns: [
        { key: "period", label: L.col.period, kind: "text" },
        { key: "visits", label: L.col.visits, kind: "count" },
        { key: "newPatients", label: L.col.newPatients, kind: "count" },
      ],
      rows: [...buckets].map(([k, v]) => ({ period: ctx.bucketLabel(k), visits: v.visits, newPatients: v.newPatients })),
      totals: { period: L.value.total, visits: totalVisits, newPatients: totalNew },
    });
    out.charts.push({ id: "visits", title: L.chart.visits, tableId: "visitsByPeriod", kind: "line", x: "period", series: ["visits"] });
    out.tables.push(this.statusTable(ctx, status));
  }

  private async patients(ctx: Ctx, out: { kpis: ReportKpi[]; tables: ReportTable[]; charts: ReportChart[] }) {
    const L = ctx.L;
    const [visits, newPatients, seen] = await Promise.all([
      this.visitsPerDay(ctx),
      this.newPatientsPerDay(ctx),
      this.prisma.base.$queryRaw<{ sex: string; date_of_birth: Date | null; estimated_age_years: number | null }[]>`
        SELECT DISTINCT p.id, p.sex::text AS sex, p.date_of_birth, p.estimated_age_years
        FROM patient_visits v JOIN patients p ON p.id = v.patient_id
        WHERE v.clinic_id = ${ctx.clinicId}::uuid AND v.status <> 'cancelled' AND v.registered_at >= ${ctx.start} AND v.registered_at < ${ctx.end}`,
    ]);
    const totalVisits = visits.reduce((a, r) => a + Number(r.visits), 0);
    const first = visits.reduce((a, r) => a + Number(r.first), 0);
    const totalNew = newPatients.reduce((a, r) => a + Number(r.n), 0);
    out.kpis.push(
      { id: "newPatients", label: L.kpi.newPatients, value: totalNew, kind: "count" },
      { id: "visits", label: L.kpi.visits, value: totalVisits, kind: "count" },
      { id: "uniquePatients", label: L.kpi.uniquePatients, value: seen.length, kind: "count" },
      { id: "firstVisits", label: L.kpi.firstVisits, value: first, kind: "count" },
      { id: "returningVisits", label: L.kpi.returningVisits, value: totalVisits - first, kind: "count" },
    );
    const perDay = new Map<string, { newPatients: number; first: number; returning: number }>();
    for (const r of visits) perDay.set(r.d, { newPatients: 0, first: Number(r.first), returning: Number(r.visits) - Number(r.first) });
    for (const r of newPatients) perDay.set(r.d, { ...(perDay.get(r.d) ?? { first: 0, returning: 0 }), newPatients: Number(r.n) });
    const buckets = intoBuckets(ctx, perDay, () => ({ newPatients: 0, first: 0, returning: 0 }));
    out.tables.push({
      id: "patientsByPeriod",
      title: L.table.patientsByPeriod,
      columns: [
        { key: "period", label: L.col.period, kind: "text" },
        { key: "newPatients", label: L.col.newPatients, kind: "count" },
        { key: "firstVisits", label: L.col.firstVisits, kind: "count" },
        { key: "returningVisits", label: L.col.returningVisits, kind: "count" },
      ],
      rows: [...buckets].map(([k, v]) => ({ period: ctx.bucketLabel(k), newPatients: v.newPatients, firstVisits: v.first, returningVisits: v.returning })),
      totals: { period: L.value.total, newPatients: totalNew, firstVisits: first, returningVisits: totalVisits - first },
    });
    out.charts.push({ id: "patients", title: L.table.patientsByPeriod, tableId: "patientsByPeriod", kind: "bars", x: "period", series: ["firstVisits", "returningVisits"] });

    const sexCount = new Map<string, number>();
    const ageCount = new Map<string, number>();
    const now = new Date();
    for (const p of seen) {
      sexCount.set(p.sex, (sexCount.get(p.sex) ?? 0) + 1);
      const age = p.date_of_birth ? Math.floor((now.getTime() - p.date_of_birth.getTime()) / (365.2425 * 86_400_000)) : p.estimated_age_years;
      const g = age == null ? "unknown" : age < 18 ? "0-17" : age < 40 ? "18-39" : age < 60 ? "40-59" : "60+";
      ageCount.set(g, (ageCount.get(g) ?? 0) + 1);
    }
    out.tables.push({
      id: "bySex",
      title: L.table.bySex,
      columns: [
        { key: "sex", label: L.col.sex, kind: "text" },
        { key: "count", label: L.col.count, kind: "count" },
        { key: "share", label: L.col.share, kind: "percent" },
      ],
      rows: (["male", "female", "other"] as const).map((s) => ({ sex: L.value.sex[s], count: sexCount.get(s) ?? 0, share: pct(sexCount.get(s) ?? 0, seen.length) })),
      totals: { sex: L.value.total, count: seen.length, share: seen.length ? 100 : 0 },
    });
    out.tables.push({
      id: "byAge",
      title: L.table.byAge,
      columns: [
        { key: "ageGroup", label: L.col.ageGroup, kind: "text" },
        { key: "count", label: L.col.count, kind: "count" },
        { key: "share", label: L.col.share, kind: "percent" },
      ],
      rows: (["0-17", "18-39", "40-59", "60+", "unknown"] as const).map((g) => ({ ageGroup: L.value.ageGroup[g], count: ageCount.get(g) ?? 0, share: pct(ageCount.get(g) ?? 0, seen.length) })),
      totals: { ageGroup: L.value.total, count: seen.length, share: seen.length ? 100 : 0 },
    });
  }

  private async appointments(ctx: Ctx, out: { kpis: ReportKpi[]; tables: ReportTable[]; charts: ReportChart[] }) {
    const L = ctx.L;
    const [status, source, doctor, perDayRows] = await Promise.all([
      this.appointmentStatus(ctx),
      this.prisma.base.$queryRaw<{ source: string; n: bigint }[]>`
        SELECT source::text AS source, COUNT(*) AS n FROM appointments
        WHERE clinic_id = ${ctx.clinicId}::uuid AND deleted_at IS NULL AND starts_at >= ${ctx.start} AND starts_at < ${ctx.end} GROUP BY 1`,
      this.prisma.base.$queryRaw<{ name: string; total: bigint; completed: bigint; no_show: bigint; cancelled: bigint }[]>`
        SELECT d.name_latin AS name, COUNT(*) AS total,
               COUNT(*) FILTER (WHERE a.status = 'completed') AS completed,
               COUNT(*) FILTER (WHERE a.status = 'no_show') AS no_show,
               COUNT(*) FILTER (WHERE a.status = 'cancelled') AS cancelled
        FROM appointments a JOIN doctors d ON d.id = a.doctor_id
        WHERE a.clinic_id = ${ctx.clinicId}::uuid AND a.deleted_at IS NULL AND a.starts_at >= ${ctx.start} AND a.starts_at < ${ctx.end}
        GROUP BY d.id, d.name_latin ORDER BY COUNT(*) DESC`,
      this.prisma.base.$queryRaw<{ d: string; total: bigint; completed: bigint; no_show: bigint; cancelled: bigint }[]>`
        SELECT (starts_at AT TIME ZONE ${TZ})::date::text AS d, COUNT(*) AS total,
               COUNT(*) FILTER (WHERE status = 'completed') AS completed,
               COUNT(*) FILTER (WHERE status = 'no_show') AS no_show,
               COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled
        FROM appointments WHERE clinic_id = ${ctx.clinicId}::uuid AND deleted_at IS NULL AND starts_at >= ${ctx.start} AND starts_at < ${ctx.end}
        GROUP BY 1`,
    ]);
    out.kpis.push(...this.appointmentKpis(ctx, status));
    const buckets = intoBuckets(
      ctx,
      new Map(perDayRows.map((r) => [r.d, { total: Number(r.total), completed: Number(r.completed), noShow: Number(r.no_show), cancelled: Number(r.cancelled) }])),
      () => ({ total: 0, completed: 0, noShow: 0, cancelled: 0 }),
    );
    const cols = [
      { key: "total", label: L.col.total, kind: "count" as const },
      { key: "completed", label: L.col.completed, kind: "count" as const },
      { key: "noShow", label: L.col.noShow, kind: "count" as const },
      { key: "cancelled", label: L.col.cancelled, kind: "count" as const },
    ];
    const sumOf = (rows: { total: number; completed: number; noShow: number; cancelled: number }[]) =>
      rows.reduce((a, r) => ({ total: a.total + r.total, completed: a.completed + r.completed, noShow: a.noShow + r.noShow, cancelled: a.cancelled + r.cancelled }), { total: 0, completed: 0, noShow: 0, cancelled: 0 });
    out.tables.push({
      id: "appointmentsByPeriod",
      title: L.table.appointmentsByPeriod,
      columns: [{ key: "period", label: L.col.period, kind: "text" }, ...cols],
      rows: [...buckets].map(([k, v]) => ({ period: ctx.bucketLabel(k), ...v })),
      totals: { period: L.value.total, ...sumOf([...buckets.values()]) },
    });
    out.charts.push({ id: "appointments", title: L.chart.appointments, tableId: "appointmentsByPeriod", kind: "line", x: "period", series: ["total", "completed"] });
    out.tables.push(this.statusTable(ctx, status));
    const srcTotal = source.reduce((a, r) => a + Number(r.n), 0);
    out.tables.push({
      id: "appointmentsBySource",
      title: L.table.appointmentsBySource,
      columns: [
        { key: "source", label: L.col.source, kind: "text" },
        { key: "count", label: L.col.count, kind: "count" },
        { key: "share", label: L.col.share, kind: "percent" },
      ],
      rows: source.map((r) => ({ source: L.value.source[r.source as keyof typeof L.value.source] ?? r.source, count: Number(r.n), share: pct(Number(r.n), srcTotal) })),
      totals: { source: L.value.total, count: srcTotal, share: srcTotal ? 100 : 0 },
    });
    const docRows = doctor.map((r) => ({ doctor: r.name, total: Number(r.total), completed: Number(r.completed), noShow: Number(r.no_show), cancelled: Number(r.cancelled) }));
    out.tables.push({
      id: "appointmentsByDoctor",
      title: L.table.appointmentsByDoctor,
      columns: [{ key: "doctor", label: L.col.doctor, kind: "text" }, ...cols],
      rows: docRows,
      totals: { doctor: L.value.total, ...sumOf(docRows) },
    });
  }

  private async treatments(ctx: Ctx, out: { kpis: ReportKpi[]; tables: ReportTable[]; charts: ReportChart[] }) {
    const L = ctx.L;
    const [kinds, icd, meds, rx] = await Promise.all([
      this.prisma.base.$queryRaw<{ kind: string; n: bigint }[]>`
        SELECT t.kind, COUNT(*) AS n FROM treatments t JOIN medical_records r ON r.id = t.medical_record_id
        WHERE t.clinic_id = ${ctx.clinicId}::uuid AND r.deleted_at IS NULL
          AND COALESCE(t.performed_at, t.created_at) >= ${ctx.start} AND COALESCE(t.performed_at, t.created_at) < ${ctx.end}
        GROUP BY t.kind ORDER BY COUNT(*) DESC LIMIT 50`,
      this.prisma.base.$queryRaw<{ icd_code: string; n: bigint }[]>`
        SELECT d.icd_code, COUNT(*) AS n FROM diagnoses d JOIN medical_records r ON r.id = d.medical_record_id
        WHERE d.clinic_id = ${ctx.clinicId}::uuid AND r.deleted_at IS NULL AND d.icd_code IS NOT NULL
          AND d.diagnosed_at >= ${ctx.start} AND d.diagnosed_at < ${ctx.end}
        GROUP BY d.icd_code ORDER BY COUNT(*) DESC LIMIT 20`,
      this.prisma.base.$queryRaw<{ dosage_form: DosageForm; name: string; strength: string | null; n: bigint }[]>`
        SELECT m.dosage_form, m.name, m.strength, COUNT(*) AS n
        FROM prescription_items pi JOIN prescriptions p ON p.id = pi.prescription_id JOIN medicines m ON m.id = pi.medicine_id
        WHERE pi.clinic_id = ${ctx.clinicId}::uuid AND p.issued_at >= ${ctx.start} AND p.issued_at < ${ctx.end}
        GROUP BY m.id, m.dosage_form, m.name, m.strength ORDER BY COUNT(*) DESC LIMIT 20`,
      this.prisma.base.$queryRaw<{ n: bigint }[]>`
        SELECT COUNT(*) AS n FROM prescriptions WHERE clinic_id = ${ctx.clinicId}::uuid AND issued_at >= ${ctx.start} AND issued_at < ${ctx.end}`,
    ]);
    const treatmentsTotal = kinds.reduce((a, r) => a + Number(r.n), 0);
    out.kpis.push(
      { id: "prescriptions", label: L.kpi.prescriptions, value: Number(rx[0]?.n ?? 0), kind: "count" },
      { id: "treatments", label: L.kpi.treatments, value: treatmentsTotal, kind: "count" },
    );
    out.tables.push({
      id: "treatmentsByKind",
      title: L.table.treatmentsByKind,
      columns: [
        { key: "kind", label: L.col.kind, kind: "text" },
        { key: "count", label: L.col.count, kind: "count" },
        { key: "share", label: L.col.share, kind: "percent" },
      ],
      rows: kinds.map((r) => ({ kind: r.kind, count: Number(r.n), share: pct(Number(r.n), treatmentsTotal) })),
      totals: { kind: L.value.total, count: treatmentsTotal, share: treatmentsTotal ? 100 : 0 },
    });
    out.charts.push({ id: "treatments", title: L.table.treatmentsByKind, tableId: "treatmentsByKind", kind: "bars", x: "kind", series: ["count"] });
    out.tables.push({
      id: "topDiagnoses",
      title: L.table.topDiagnoses,
      columns: [
        { key: "icdCode", label: L.col.icdCode, kind: "text" },
        { key: "count", label: L.col.count, kind: "count" },
      ],
      rows: icd.map((r) => ({ icdCode: r.icd_code, count: Number(r.n) })),
    });
    out.tables.push({
      id: "topMedicines",
      title: L.table.topMedicines,
      columns: [
        { key: "medicine", label: L.col.medicine, kind: "text" },
        { key: "lines", label: L.col.lines, kind: "count" },
      ],
      rows: meds.map((r) => ({ medicine: medicineLabel({ dosageForm: r.dosage_form, name: r.name, strength: r.strength }), lines: Number(r.n) })),
    });
  }
}

