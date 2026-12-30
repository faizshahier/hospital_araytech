import { Injectable } from "@nestjs/common";
import {
  CLINIC_TIME_ZONE,
  LOCALE_INFO,
  PERMISSIONS,
  dayRange,
  formatMonthYear,
  gregorianMonthRange,
  jalaliMonthRange,
  minorToMoney,
  moneyToMinor,
  normalizeMoney,
  toJalaliInZone,
  toZonedWallTime,
  type DashboardView,
  type Locale,
} from "@arya-hms/shared";
import { Prisma } from "@arya-hms/db";
import type { AuthUser } from "../auth/auth.types";
import { PatientAccess } from "../patients/patient-access.service";
import { PrismaService } from "../prisma/prisma.service";

const TZ = CLINIC_TIME_ZONE;
const m = (v: string | null | undefined) => moneyToMinor(normalizeMoney(v ?? "0") ?? "0");
const iso = (d: Date) => {
  const w = toZonedWallTime(d);
  return `${w.year}-${String(w.month).padStart(2, "0")}-${String(w.day).padStart(2, "0")}`;
};
const shift = (day: string, n: number) => {
  const [y, mo, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, mo - 1, d + n)).toISOString().slice(0, 10);
};

/**
 * The home screen. Each card is computed only when the user's permissions allow it, so a receptionist never
 * receives revenue numbers and a doctor never receives money totals at all.
 */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async get(user: AuthUser, locale: Locale): Promise<DashboardView> {
    const has = (p: string) => user.permissions.has(p);
    const clinicId = user.clinicId;
    const now = new Date();
    const today = dayRange(now);
    const persian = LOCALE_INFO[locale].calendar === "persian";
    const w = toZonedWallTime(now);
    const j = toJalaliInZone(now);
    const month = persian ? jalaliMonthRange(j.jy, j.jm) : gregorianMonthRange(w.year, w.month);
    const monthLabel = formatMonthYear(now, locale, user.digitStyle);

    const view: DashboardView = { today: iso(now), monthLabel, currency: "AFN", cards: {}, recent: [], recentScope: has(PERMISSIONS.AUDIT_READ) ? "clinic" : "mine" };
    const jobs: Promise<unknown>[] = [];

    if (has(PERMISSIONS.PATIENTS_READ) || has(PERMISSIONS.PATIENTS_READ_OWN)) {
      jobs.push(
        (async () => {
          // A doctor limited to own patients counts only them.
          let scope = {};
          if (!has(PERMISSIONS.PATIENTS_READ)) {
            const d = await this.prisma.db.doctor.findFirst({ where: { userId: user.id }, select: { id: true } });
            scope = d ? PatientAccess.patientsOf(d.id) : { id: { in: [] } };
          }
          const [total, fresh] = await Promise.all([
            this.prisma.db.patient.count({ where: scope }),
            this.prisma.db.patient.count({ where: { ...scope, createdAt: { gte: month.start, lt: month.end } } }),
          ]);
          view.cards.patientsTotal = total;
          view.cards.patientsNewThisMonth = fresh;
        })(),
      );
    }

    const readAll = has(PERMISSIONS.APPOINTMENTS_READ);
    const readOwn = has(PERMISSIONS.APPOINTMENTS_READ_OWN);
    if (readAll || readOwn) {
      jobs.push(
        (async () => {
          let doctorId: string | undefined;
          if (!readAll) {
            const d = await this.prisma.db.doctor.findFirst({ where: { userId: user.id }, select: { id: true } });
            doctorId = d?.id ?? "00000000-0000-0000-0000-000000000000";
          }
          const where = { startsAt: { gte: today.start, lt: today.end }, ...(doctorId ? { doctorId } : {}) };
          const grouped = await this.prisma.db.appointment.groupBy({ by: ["status"], where, _count: { _all: true } });
          view.cards.appointmentsToday = {
            total: grouped.reduce((a, g) => a + g._count._all, 0),
            byStatus: Object.fromEntries(grouped.map((g) => [g.status, g._count._all])),
          };
          // Appointments per day: the last 7 and the next 7 days.
          const from = shift(view.today, -7);
          const rows = await this.prisma.base.$queryRaw<{ d: string; n: bigint }[]>`
            SELECT (starts_at AT TIME ZONE ${TZ})::date::text AS d, COUNT(*) AS n FROM appointments
            WHERE clinic_id = ${clinicId}::uuid AND deleted_at IS NULL AND status NOT IN ('cancelled')
              AND starts_at >= ${dayRange(new Date(Date.parse(`${from}T12:00:00Z`))).start}
              AND starts_at < ${dayRange(new Date(Date.parse(`${shift(view.today, 7)}T12:00:00Z`))).end}
              ${doctorId ? Prisma.sql`AND doctor_id = ${doctorId}::uuid` : Prisma.empty}
            GROUP BY 1`;
          const by = new Map(rows.map((r) => [r.d, Number(r.n)]));
          view.appointments14 = Array.from({ length: 15 }, (_, i) => shift(from, i)).map((d) => ({ date: d, count: by.get(d) ?? 0 }));
        })(),
      );
      if (readAll) jobs.push(this.prisma.db.appointmentRequest.count({ where: { status: "pending" } }).then((n) => (view.cards.pendingRequests = n)));
    }

    if (has(PERMISSIONS.MEDICAL_READ) || readAll) {
      jobs.push(this.prisma.db.patientVisit.count({ where: { registeredAt: { gte: today.start, lt: today.end }, status: { not: "cancelled" } } }).then((n) => (view.cards.visitsToday = n)));
    }

    if (has(PERMISSIONS.PAYMENTS_READ)) {
      jobs.push(
        this.prisma.base
          .$queryRaw<{ s: string | null }[]>`SELECT SUM(balance)::text AS s FROM v_patient_balances WHERE clinic_id = ${clinicId}::uuid AND balance > 0`
          .then((r) => (view.cards.outstanding = minorToMoney(m(r[0]?.s)))),
      );
    }

    if (has(PERMISSIONS.REPORTS_FINANCIAL)) {
      jobs.push(
        (async () => {
          const from = shift(view.today, -29);
          const start = dayRange(new Date(Date.parse(`${from}T12:00:00Z`))).start;
          const lo = start < month.start ? start : month.start;
          const rows = await this.prisma.base.$queryRaw<{ d: string; kind: string; s: string }[]>`
            SELECT (occurred_at AT TIME ZONE ${TZ})::date::text AS d, kind::text AS kind, SUM(amount)::text AS s
            FROM financial_transactions WHERE clinic_id = ${clinicId}::uuid AND occurred_at >= ${lo} AND occurred_at < ${today.end}
            GROUP BY 1, 2`;
          const monthStartDay = iso(month.start);
          let receivedToday = 0n;
          let receivedMonth = 0n;
          let outMonth = 0n;
          let expensesMonth = 0n;
          const series = new Map<string, { received: bigint; expenses: bigint }>();
          for (const r of rows) {
            const a = m(r.s);
            const inMonth = r.d >= monthStartDay;
            const s = series.get(r.d) ?? { received: 0n, expenses: 0n };
            if (r.kind === "payment") {
              s.received += a;
              if (r.d === view.today) receivedToday += a;
              if (inMonth) receivedMonth += a;
            } else if (r.kind === "expense" || r.kind === "expense_reversal") {
              const signed = r.kind === "expense" ? a : -a;
              s.expenses += signed;
              if (inMonth) expensesMonth += signed;
            } else if (inMonth) {
              outMonth += a; // refunds and reversals
            }
            series.set(r.d, s);
          }
          view.cards.receivedToday = minorToMoney(receivedToday);
          view.cards.receivedThisMonth = minorToMoney(receivedMonth);
          view.cards.expensesThisMonth = minorToMoney(expensesMonth);
          view.cards.netThisMonth = minorToMoney(receivedMonth - outMonth - expensesMonth);
          view.money30 = Array.from({ length: 30 }, (_, i) => shift(from, i)).map((d) => ({
            date: d,
            received: minorToMoney(series.get(d)?.received ?? 0n),
            expenses: minorToMoney(series.get(d)?.expenses ?? 0n),
          }));
        })(),
      );
    } else if (has(PERMISSIONS.EXPENSES_READ)) {
      jobs.push(
        this.prisma.base
          .$queryRaw<{ s: string | null }[]>`
            SELECT SUM(CASE WHEN kind = 'expense' THEN amount ELSE -amount END)::text AS s FROM financial_transactions
            WHERE clinic_id = ${clinicId}::uuid AND kind IN ('expense', 'expense_reversal') AND occurred_at >= ${month.start} AND occurred_at < ${month.end}`
          .then((r) => (view.cards.expensesThisMonth = minorToMoney(m(r[0]?.s)))),
      );
    }

    jobs.push(
      (async () => {
        const rows = await this.prisma.base.activityLog.findMany({
          where: { clinicId, ...(view.recentScope === "mine" ? { actorId: user.id } : {}) },
          orderBy: { createdAt: "desc" },
          take: 12,
          select: { id: true, action: true, createdAt: true, actorId: true, entityType: true },
        });
        const ids = [...new Set(rows.map((r) => r.actorId).filter((x): x is string => !!x))];
        const names = new Map((await this.prisma.base.user.findMany({ where: { id: { in: ids }, clinicId }, select: { id: true, fullName: true } })).map((u) => [u.id, u.fullName]));
        view.recent = rows.map((r) => ({ id: r.id, action: r.action, at: r.createdAt.toISOString(), actor: r.actorId ? (names.get(r.actorId) ?? null) : null, entityType: r.entityType }));
      })(),
    );

    jobs.push(this.prisma.base.clinic.findUnique({ where: { id: clinicId }, select: { currency: true } }).then((c) => (view.currency = c?.currency ?? "AFN")));
    await Promise.all(jobs);
    return view;
  }
}
