/**
 * Dashboard, reports and exports end to end against the TEST database: per-permission dashboard cards,
 * report numbers matching the ledger, Solar Hijri month buckets in fa, permission checks, and Excel exports
 * produced by the background worker (downloaded and opened).
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import argon2 from "argon2";
import { Workbook } from "exceljs";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, permissionGroup, toZonedWallTime, type SystemRoleKey } from "@arya-hms/shared";
import { createPrismaClient, type PrismaClient } from "@arya-hms/db";
import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/bootstrap";

const run = randomUUID().slice(0, 8);
const PASSWORD = "Test-Password-2026";
let app: NestExpressApplication;
let prisma: PrismaClient;
let clinicId: string;
let branchId: string;
let doctorId: string;
let today: string;
const cookies: Record<string, string> = {};

const http = () => request(app.getHttpServer());
const as = (who: string) => ({ Cookie: cookies[who]! });

async function login(email: string) {
  const res = await http().post("/api/v1/auth/login").send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return ((res.headers["set-cookie"] as unknown as string[]) ?? []).map((c) => c.split(";")[0]).join("; ");
}

async function waitForExport(id: string, who: string) {
  for (let i = 0; i < 60; i += 1) {
    const res = await http().get(`/api/v1/reports/exports/${id}`).set(as(who));
    if (res.body.data.status === "completed" || res.body.data.status === "failed") return res.body.data;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("export did not finish");
}

beforeAll(async () => {
  prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL });
  clinicId = (await prisma.clinic.create({ data: { name: "Reports e2e", slug: `e2e-reports-${run}` } })).id;
  branchId = (await prisma.clinicBranch.create({ data: { clinicId, name: "Main", isMain: true } })).id;
  await prisma.clinicSettings.create({ data: { clinicId } });
  const cash = (await prisma.paymentMethod.create({ data: { clinicId, key: "cash", printLabel: "CASH", name: { en: "Cash", fa: "نقد" } } })).id;
  await prisma.service.create({ data: { clinicId, code: "OPD", name: "OPD consultation", price: "1000.00" } });
  const rent = (await prisma.expenseCategory.create({ data: { clinicId, key: "rent", name: { en: "Rent", fa: "کرایه" } } })).id;
  await prisma.permission.createMany({ data: ALL_PERMISSIONS.map((key) => ({ key, group: permissionGroup(key) })), skipDuplicates: true });
  const perms = new Map((await prisma.permission.findMany()).map((p) => [p.key, p.id]));
  const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
  const users: Record<string, string> = {};
  for (const key of ["super_admin", "receptionist", "doctor", "accountant"] as SystemRoleKey[]) {
    const role = await prisma.role.create({
      data: { clinicId, key, name: key, permissions: { create: DEFAULT_ROLE_PERMISSIONS[key].map((k) => ({ permissionId: perms.get(k)! })) } },
    });
    const short = key === "super_admin" ? "admin" : key === "receptionist" ? "reception" : key;
    users[short] = (
      await prisma.user.create({ data: { clinicId, email: `${short}-${run}@e2e.test`, fullName: short, passwordHash: hash, digitStyle: "latin", roles: { create: { roleId: role.id } } } })
    ).id;
  }
  doctorId = (await prisma.doctor.create({ data: { clinicId, nameLatin: "Dr. Report", userId: users.doctor } })).id;
  const w = toZonedWallTime(new Date());
  today = `${w.year}-${String(w.month).padStart(2, "0")}-${String(w.day).padStart(2, "0")}`;

  // Today: two patients (one returning), two visits, appointments in three statuses.
  const p1 = (await prisma.patient.create({ data: { clinicId, patientCode: `R1-${run}`, nameLatin: "First Patient", sex: "male", estimatedAgeYears: 30, ageIsEstimated: true } })).id;
  const p2 = (await prisma.patient.create({ data: { clinicId, patientCode: `R2-${run}`, nameLatin: "Second Patient", sex: "female", estimatedAgeYears: 65, ageIsEstimated: true } })).id;
  const longAgo = new Date(Date.now() - 200 * 86_400_000);
  await prisma.patientVisit.create({ data: { clinicId, branchId, patientId: p2, visitNo: `V0-${run}`, consultantDoctorId: doctorId, registeredAt: longAgo, status: "closed" } });
  await prisma.patientVisit.createMany({
    data: [
      { clinicId, branchId, patientId: p1, visitNo: `V1-${run}`, consultantDoctorId: doctorId },
      { clinicId, branchId, patientId: p2, visitNo: `V2-${run}`, consultantDoctorId: doctorId },
    ],
  });
  const at = (h: number) => new Date(Date.now() - h * 60_000);
  await prisma.appointment.createMany({
    data: [
      { clinicId, branchId, patientId: p1, doctorId, startsAt: at(120), endsAt: at(100), status: "completed", source: "reception" },
      { clinicId, branchId, patientId: p2, doctorId, startsAt: at(90), endsAt: at(70), status: "no_show", source: "website" },
      { clinicId, branchId, patientId: p2, doctorId, startsAt: at(60), endsAt: at(40), status: "cancelled", source: "phone" },
    ],
  });

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();
  for (const u of ["admin", "reception", "doctor", "accountant"]) cookies[u] = await login(`${u}-${run}@e2e.test`);

  // Money through the real API, so the ledger is written as in production.
  const inv = await http().post("/api/v1/invoices").set(as("reception")).send({ patientId: p1, items: [{ description: "OPD consultation", unitPrice: "1000" }] });
  await http().post("/api/v1/invoices").set(as("reception")).send({ patientId: p2, items: [{ description: "OPD consultation", unitPrice: "1500" }] });
  await http().post("/api/v1/payments").set(as("reception")).send({ patientId: p1, paymentMethodId: cash, amount: "1000", allocations: [{ invoiceId: inv.body.data.id, amount: "1000" }] });
  const p = await http().post("/api/v1/payments").set(as("reception")).send({ patientId: p2, paymentMethodId: cash, amount: "300", allocations: [] });
  await http().post(`/api/v1/payments/${p.body.data.id}/refunds`).set(as("accountant")).send({ amount: "100", reason: "changed plan" });
  await http().post("/api/v1/expenses").set(as("accountant")).send({ categoryId: rent, amount: "400", spentOn: today, description: "Rent share" });
});

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe("dashboard", () => {
  it("shows each role only the cards its permissions allow", async () => {
    const admin = (await http().get("/api/v1/dashboard?locale=en").set(as("admin"))).body.data;
    expect(admin.cards).toMatchObject({ receivedToday: "1300.00", expensesThisMonth: "400.00", outstanding: "1500.00", visitsToday: 2 });
    expect(admin.cards.appointmentsToday.total).toBe(3);
    expect(admin.money30).toHaveLength(30);
    expect(admin.recentScope).toBe("clinic");

    const reception = (await http().get("/api/v1/dashboard").set(as("reception"))).body.data;
    expect(reception.cards.receivedToday).toBeUndefined();
    expect(reception.money30).toBeUndefined();
    expect(reception.cards.outstanding).toBe("1500.00");
    expect(reception.cards.appointmentsToday.total).toBe(3);
    expect(reception.recentScope).toBe("mine");

    const doctor = (await http().get("/api/v1/dashboard").set(as("doctor"))).body.data;
    expect(doctor.cards.receivedToday).toBeUndefined();
    expect(doctor.cards.appointmentsToday.total).toBe(3); // own appointments only — all three are Dr. Report's
    expect(doctor.cards.visitsToday).toBe(2);
  });
});

describe("reports", () => {
  it("adds up money from the ledger", async () => {
    const res = await http().get(`/api/v1/reports/run?type=summary&from=${today}&to=${today}&locale=en`).set(as("admin"));
    expect(res.status).toBe(200);
    const kpi = Object.fromEntries(res.body.data.kpis.map((k: { id: string; value: unknown }) => [k.id, k.value]));
    expect(kpi).toMatchObject({ received: "1300.00", refunds: "100.00", expenses: "400.00", net: "800.00", invoiced: "2500.00", outstanding: "1500.00", visits: 2, appointments: 3, completed: 1, noShows: 1, noShowRate: 50 });
    const money = res.body.data.tables.find((t: { id: string }) => t.id === "moneyByPeriod");
    expect(money.totals).toMatchObject({ received: "1300.00", net: "800.00" });
  });

  it("splits first and return visits and groups patients by age", async () => {
    const res = await http().get(`/api/v1/reports/run?type=patients&from=${today}&to=${today}&locale=en`).set(as("admin"));
    const kpi = Object.fromEntries(res.body.data.kpis.map((k: { id: string; value: unknown }) => [k.id, k.value]));
    expect(kpi).toMatchObject({ visits: 2, firstVisits: 1, returningVisits: 1, uniquePatients: 2, newPatients: 2 });
    const age = res.body.data.tables.find((t: { id: string }) => t.id === "byAge");
    expect(age.rows.find((r: { ageGroup: string }) => r.ageGroup === "60 and over").count).toBe(1);
  });

  it("uses Solar Hijri months and Dari labels for long periods in fa", async () => {
    const from = new Date(Date.now() - 120 * 86_400_000).toISOString().slice(0, 10);
    const res = await http().get(`/api/v1/reports/run?type=revenue&from=${from}&to=${today}&locale=fa`).set(as("accountant"));
    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe("گزارش عواید");
    const money = res.body.data.tables.find((t: { id: string }) => t.id === "moneyByPeriod");
    expect(money.rows.length).toBeGreaterThanOrEqual(4);
    expect(money.rows.length).toBeLessThanOrEqual(6);
    expect(money.rows[0].period).toMatch(/[آ-ی]/); // a Persian month name, not a date
    const svc = res.body.data.tables.find((t: { id: string }) => t.id === "byService");
    expect(svc.totals.amount).toBe("2500.00");
  });

  it("enforces financial vs operational report permissions", async () => {
    expect((await http().get(`/api/v1/reports/run?type=patients&from=${today}&to=${today}`).set(as("accountant"))).status).toBe(403);
    expect((await http().get(`/api/v1/reports/run?type=summary&from=${today}&to=${today}`).set(as("reception"))).status).toBe(403);
    // The accountant's summary has only the money part.
    const acc = await http().get(`/api/v1/reports/run?type=summary&from=${today}&to=${today}`).set(as("accountant"));
    expect(acc.body.data.kpis.map((k: { id: string }) => k.id)).not.toContain("visits");
    const tooLong = await http().get(`/api/v1/reports/run?type=summary&from=2024-01-01&to=${today}`).set(as("admin"));
    expect(tooLong.status).toBe(400);
  });

  it("reports outstanding balances by age", async () => {
    const res = await http().get(`/api/v1/reports/run?type=outstanding&from=${today}&to=${today}&locale=en`).set(as("accountant"));
    const aging = res.body.data.tables.find((t: { id: string }) => t.id === "aging");
    expect(aging.rows[0]).toMatchObject({ ageBucket: "0–30 days", invoices: 1, amount: "1500.00" });
  });
});

describe("exports", () => {
  it("builds an Excel file in the background, right-to-left for Dari", async () => {
    const res = await http().post("/api/v1/reports/exports").set(as("admin")).send({ type: "summary", format: "xlsx", from: today, to: today, locale: "fa" });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe("queued");
    const done = await waitForExport(res.body.data.id, "admin");
    expect(done.status).toBe("completed");

    const link = await http().get(`/api/v1/reports/exports/${res.body.data.id}/download`).set(as("admin"));
    expect(link.status).toBe(200);
    const file = await fetch(link.body.data.url);
    expect(file.ok).toBe(true);
    const wb = new Workbook();
    await wb.xlsx.load(Buffer.from(await file.arrayBuffer()) as unknown as ArrayBuffer);
    const first = wb.worksheets[0]!;
    expect(first.views[0]?.rightToLeft).toBe(true);
    expect(String(first.getCell("A1").value)).toBe("گزارش خلاصه");
    const values = first.getSheetValues().flat().filter((v) => typeof v === "number");
    expect(values).toContain(1300);
    expect(wb.worksheets.length).toBeGreaterThan(1);
    expect(await prisma.activityLog.count({ where: { clinicId, action: { in: ["report.exported", "report.downloaded"] } } })).toBeGreaterThanOrEqual(2);
  });

  it("keeps exports private to the person who asked and checks permissions", async () => {
    const mine = await http().post("/api/v1/reports/exports").set(as("accountant")).send({ type: "expenses", format: "xlsx", from: today, to: today });
    expect(mine.status).toBe(201);
    expect((await http().get(`/api/v1/reports/exports/${mine.body.data.id}`).set(as("doctor"))).status).toBe(403); // no report permission at all
    const forbidden = await http().post("/api/v1/reports/exports").set(as("accountant")).send({ type: "treatments", format: "xlsx", from: today, to: today });
    expect(forbidden.status).toBe(403);
    const list = await http().get("/api/v1/reports/exports").set(as("accountant"));
    expect(list.body.data.map((e: { id: string }) => e.id)).toContain(mine.body.data.id);
    expect((await waitForExport(mine.body.data.id, "accountant")).status).toBe("completed");
  });
});
