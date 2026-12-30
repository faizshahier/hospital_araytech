/**
 * Billing end to end against the TEST database: server-side totals, allocation (auto and explicit),
 * credit, refunds, reversals, voids, the append-only ledger, concurrency, receipts and expenses.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import argon2 from "argon2";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, permissionGroup, type SystemRoleKey } from "@arya-hms/shared";
import { createPrismaClient, type PrismaClient } from "@arya-hms/db";
import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/bootstrap";

const run = randomUUID().slice(0, 8);
const PASSWORD = "Test-Password-2026";
let app: NestExpressApplication;
let prisma: PrismaClient;
let clinicId: string;
let cash: string;
let opd: string;
let category: string;
const cookies: Record<string, string> = {};

const http = () => request(app.getHttpServer());
const as = (who: string) => ({ Cookie: cookies[who]! });

async function login(email: string) {
  const res = await http().post("/api/v1/auth/login").send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return ((res.headers["set-cookie"] as unknown as string[]) ?? []).map((c) => c.split(";")[0]).join("; ");
}

async function newPatient(name = "Bill Patient") {
  return (await prisma.patient.create({ data: { clinicId, patientCode: `P-${randomUUID().slice(0, 8)}`, title: "mr", nameLatin: name, sex: "male", estimatedAgeYears: 45, ageIsEstimated: true } })).id;
}

async function invoice(patientId: string, price: string, extra: Record<string, unknown> = {}) {
  const res = await http()
    .post("/api/v1/invoices")
    .set(as("reception"))
    .send({ patientId, items: [{ serviceId: opd, description: "OPD consultation", quantity: 1, unitPrice: price }], ...extra });
  expect(res.status).toBe(201);
  return res.body.data as { id: string; invoiceNo: string; total: string; status: string };
}

async function pay(patientId: string, amount: string, extra: Record<string, unknown> = {}, who = "reception") {
  return http().post("/api/v1/payments").set(as(who)).send({ patientId, paymentMethodId: cash, amount, ...extra });
}

async function getInvoice(id: string) {
  return (await http().get(`/api/v1/invoices/${id}`).set(as("accountant"))).body.data as { status: string; paid: string; balanceDue: string };
}

async function balance(patientId: string) {
  return (await http().get(`/api/v1/billing/patients/${patientId}`).set(as("accountant"))).body.data as { balance: string; credit: string };
}

beforeAll(async () => {
  prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL });
  clinicId = (await prisma.clinic.create({ data: { name: "Billing e2e", slug: `e2e-billing-${run}` } })).id;
  await prisma.clinicBranch.create({ data: { clinicId, name: "Main", isMain: true } });
  await prisma.clinicSettings.create({ data: { clinicId, letterhead: { phones: ["+93700000000"], address: "Kabul" } } });
  cash = (await prisma.paymentMethod.create({ data: { clinicId, key: "cash", printLabel: "CASH", name: { en: "Cash" } } })).id;
  opd = (await prisma.service.create({ data: { clinicId, code: "OPD", name: "OPD consultation", price: "1000.00" } })).id;
  category = (await prisma.expenseCategory.create({ data: { clinicId, key: "rent", name: { en: "Rent" } } })).id;
  await prisma.permission.createMany({ data: ALL_PERMISSIONS.map((key) => ({ key, group: permissionGroup(key) })), skipDuplicates: true });
  const perms = new Map((await prisma.permission.findMany()).map((p) => [p.key, p.id]));
  const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
  for (const key of ["super_admin", "receptionist", "doctor", "accountant"] as SystemRoleKey[]) {
    const role = await prisma.role.create({
      data: { clinicId, key, name: key, permissions: { create: DEFAULT_ROLE_PERMISSIONS[key].map((k) => ({ permissionId: perms.get(k)! })) } },
    });
    const short = key === "super_admin" ? "admin" : key === "receptionist" ? "reception" : key;
    await prisma.user.create({ data: { clinicId, email: `${short}-${run}@e2e.test`, fullName: short, passwordHash: hash, roles: { create: { roleId: role.id } } } });
  }
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();
  for (const u of ["admin", "reception", "doctor", "accountant"]) cookies[u] = await login(`${u}-${run}@e2e.test`);
});

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe("permissions", () => {
  it("lets reception take payments but only the accountant/admin reverse, refund and manage expenses", async () => {
    const pid = await newPatient();
    expect((await pay(pid, "100", {}, "doctor")).status).toBe(403);
    const p = await pay(pid, "100");
    expect(p.status).toBe(201);
    expect((await http().post(`/api/v1/payments/${p.body.data.id}/reverse`).set(as("reception")).send({ reason: "mistake" })).status).toBe(403);
    expect((await http().post(`/api/v1/payments/${p.body.data.id}/refunds`).set(as("reception")).send({ amount: "10", reason: "back" })).status).toBe(403);
    expect((await http().get("/api/v1/expenses").set(as("reception"))).status).toBe(403);
    expect((await http().get("/api/v1/billing/ledger").set(as("reception"))).status).toBe(403);
    expect((await http().get("/api/v1/billing/ledger").set(as("accountant"))).status).toBe(200);
  });
});

describe("invoices", () => {
  it("calculates totals on the server and numbers invoices per Solar Hijri year", async () => {
    const pid = await newPatient();
    const res = await http()
      .post("/api/v1/invoices")
      .set(as("reception"))
      .send({
        patientId: pid,
        discount: "۱۰۰",
        items: [
          { serviceId: opd, description: "OPD consultation", quantity: 1, unitPrice: "1000" },
          { serviceId: null, description: "Dressing", quantity: 2, unitPrice: "150.50" },
        ],
      });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ subtotal: "1301.00", discount: "100.00", total: "1201.00", status: "issued", balanceDue: "1201.00" });
    expect(res.body.data.invoiceNo).toMatch(/^INV14\d{2}\d{5}$/);

    const tooMuch = await http().post("/api/v1/invoices").set(as("reception")).send({ patientId: pid, discount: "2000", items: [{ description: "OPD", unitPrice: "1000" }] });
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.error.details[0]).toMatchObject({ path: "discount", message: "validation.discount_too_large" });
  });
});

describe("payments", () => {
  it("pays the oldest invoices first, issues a receipt and writes the ledger", async () => {
    const pid = await newPatient();
    const a = await invoice(pid, "1000");
    const b = await invoice(pid, "500");
    const res = await pay(pid, "1200");
    expect(res.status).toBe(201);
    const p = res.body.data;
    expect(p.receiptNo).toMatch(/^R14\d{2}\d{5}$/);
    expect(p.allocations.map((x: { invoiceId: string; amount: string }) => [x.invoiceId, x.amount])).toEqual([
      [a.id, "1000.00"],
      [b.id, "200.00"],
    ]);
    expect(p.credit).toBe("0.00");
    expect((await getInvoice(a.id)).status).toBe("paid");
    expect(await getInvoice(b.id)).toMatchObject({ status: "partially_paid", balanceDue: "300.00" });
    expect((await balance(pid)).balance).toBe("300.00");

    const ledger = await prisma.financialTransaction.findMany({ where: { paymentId: p.id } });
    expect(ledger).toMatchObject([{ kind: "payment", direction: "in" }]);
    expect(ledger[0]!.amount.toFixed(2)).toBe("1200.00");
    const receipt = await prisma.paymentReceipt.findUnique({ where: { paymentId: p.id } });
    expect(receipt?.amountInWords).toBe("One Thousand Two Hundred");
  });

  it("keeps overpayment as credit, refunds only unused credit, and applies credit to a new invoice", async () => {
    const pid = await newPatient();
    const a = await invoice(pid, "300");
    const p = (await pay(pid, "500")).body.data;
    expect(p.credit).toBe("200.00");
    expect((await balance(pid)).credit).toBe("200.00");

    const tooMuch = await http().post(`/api/v1/payments/${p.id}/refunds`).set(as("accountant")).send({ amount: "250", reason: "patient asked" });
    expect(tooMuch.status).toBe(409);
    expect(tooMuch.body.error.code).toBe("CREDIT_TOO_SMALL");

    const b = await invoice(pid, "150");
    const applied = await http().post(`/api/v1/payments/${p.id}/allocations`).set(as("reception")).send({ invoiceId: b.id, amount: "150" });
    expect(applied.status).toBe(201);
    expect(applied.body.data.credit).toBe("50.00");
    expect((await getInvoice(b.id)).status).toBe("paid");

    const refund = await http().post(`/api/v1/payments/${p.id}/refunds`).set(as("accountant")).send({ amount: "50", reason: "change returned" });
    expect(refund.status).toBe(201);
    expect(refund.body.data.credit).toBe("0.00");
    const out = await prisma.financialTransaction.findFirst({ where: { paymentId: p.id, kind: "refund" } });
    expect(out?.direction).toBe("out");
    expect((await getInvoice(a.id)).status).toBe("paid");
  });

  it("refuses to allocate more than an invoice still owes", async () => {
    const pid = await newPatient();
    const a = await invoice(pid, "400");
    const res = await pay(pid, "500", { allocations: [{ invoiceId: a.id, amount: "500" }] });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("ALLOCATION_TOO_LARGE");
    expect(await prisma.payment.count({ where: { patientId: pid } })).toBe(0); // nothing half-written
  });

  it("reverses a payment with a reason, never editing it, and reopens its invoices", async () => {
    const pid = await newPatient();
    const a = await invoice(pid, "800");
    const p = (await pay(pid, "800")).body.data;
    expect((await getInvoice(a.id)).status).toBe("paid");

    const noReason = await http().post(`/api/v1/payments/${p.id}/reverse`).set(as("accountant")).send({ reason: "" });
    expect(noReason.status).toBe(400);
    const res = await http().post(`/api/v1/payments/${p.id}/reverse`).set(as("accountant")).send({ reason: "Entered for the wrong patient" });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: "reversed", amount: "800.00", reversalReason: "Entered for the wrong patient" });
    expect((await getInvoice(a.id)).status).toBe("issued");
    expect((await balance(pid)).balance).toBe("800.00");

    const rows = await prisma.financialTransaction.findMany({ where: { paymentId: p.id }, orderBy: { occurredAt: "asc" } });
    expect(rows.map((r) => r.kind)).toEqual(["payment", "payment_reversal"]);
    expect(rows[1]!.reversalOfId).toBe(rows[0]!.id);
    expect((await http().post(`/api/v1/payments/${p.id}/reverse`).set(as("accountant")).send({ reason: "again" })).status).toBe(409);
  });

  it("does not reverse a payment that already has refunds", async () => {
    const pid = await newPatient();
    const p = (await pay(pid, "300")).body.data; // no invoices: all credit
    await http().post(`/api/v1/payments/${p.id}/refunds`).set(as("accountant")).send({ amount: "100", reason: "partly back" });
    const res = await http().post(`/api/v1/payments/${p.id}/reverse`).set(as("accountant")).send({ reason: "mistake" });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("PAYMENT_HAS_REFUNDS");
  });

  it("turns money on a voided invoice into credit", async () => {
    const pid = await newPatient();
    const a = await invoice(pid, "600");
    const p = (await pay(pid, "600")).body.data;
    const res = await http().post(`/api/v1/invoices/${a.id}/void`).set(as("accountant")).send({ reason: "Service not given" });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("void");
    expect(await balance(pid)).toMatchObject({ balance: "0.00", credit: "600.00" });
    const after = (await http().get(`/api/v1/payments/${p.id}`).set(as("accountant"))).body.data;
    expect(after.credit).toBe("600.00");
    expect((await http().post(`/api/v1/invoices/${a.id}/void`).set(as("accountant")).send({ reason: "again" })).status).toBe(409);
  });

  it("never lets two desks pay the same balance twice", async () => {
    const pid = await newPatient();
    const a = await invoice(pid, "1000");
    const results = await Promise.all(Array.from({ length: 4 }, () => pay(pid, "1000", { allocations: [{ invoiceId: a.id, amount: "1000" }] })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(3);
    expect(await getInvoice(a.id)).toMatchObject({ status: "paid", paid: "1000.00" });
  });
});

describe("receipts", () => {
  it("prints an English bill with amount in words and marks reprints as duplicates", async () => {
    const pid = await newPatient("Amina Noori");
    await invoice(pid, "1500", { discount: "250" });
    const p = (await pay(pid, "1000")).body.data;
    const view = await http().get(`/api/v1/payments/${p.id}/receipt`).set(as("reception"));
    expect(view.status).toBe(200);
    expect(view.body.data).toMatchObject({
      total: "1500.00",
      discount: "250.00",
      paid: "1000.00",
      balanceDue: "250.00",
      amountInWords: "One Thousand",
      paymentLabel: "CASH",
      currency: "AFN",
      printCount: 0,
    });
    expect(view.body.data.lines).toEqual([{ description: "OPD consultation", quantity: 1, amount: "1500.00" }]);

    const first = await http().post(`/api/v1/payments/${p.id}/receipt/print`).set(as("reception"));
    expect(first.body.data).toEqual({ printCount: 1, duplicate: false });
    const second = await http().post(`/api/v1/payments/${p.id}/receipt/print`).set(as("reception"));
    expect(second.body.data).toEqual({ printCount: 2, duplicate: true });
    expect(await prisma.activityLog.count({ where: { clinicId, action: "receipt.printed" } })).toBeGreaterThanOrEqual(2);

    // A later payment does not change what the old receipt says was still due.
    await pay(pid, "250");
    expect((await http().get(`/api/v1/payments/${p.id}/receipt`).set(as("reception"))).body.data.balanceDue).toBe("250.00");
  });
});

describe("expenses and ledger", () => {
  it("records and reverses expenses through the ledger and sums the day", async () => {
    const future = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
    expect((await http().post("/api/v1/expenses").set(as("accountant")).send({ categoryId: category, amount: "100", spentOn: future, description: "Paper" })).status).toBe(400);

    const before = (await http().get("/api/v1/billing/summary").set(as("accountant"))).body.data;
    const today = before.date as string;
    const e = await http().post("/api/v1/expenses").set(as("accountant")).send({ categoryId: category, paymentMethodId: cash, amount: "2500", spentOn: today, description: "Monthly rent" });
    expect(e.status).toBe(201);
    const mid = (await http().get("/api/v1/billing/summary").set(as("accountant"))).body.data;
    expect(Number(mid.expensesOut) - Number(before.expensesOut)).toBe(2500);

    const rev = await http().post(`/api/v1/expenses/${e.body.data.id}/reverse`).set(as("accountant")).send({ reason: "Recorded twice" });
    expect(rev.status).toBe(200);
    expect(rev.body.data.status).toBe("reversed");
    const after = (await http().get("/api/v1/billing/summary").set(as("accountant"))).body.data;
    expect(after.expensesOut).toBe(before.expensesOut);

    const ledger = await http().get(`/api/v1/billing/ledger?kind=expense_reversal`).set(as("accountant"));
    expect(ledger.body.data[0]).toMatchObject({ kind: "expense_reversal", direction: "in", amount: "2500.00", reason: "Recorded twice" });
  });

  it("lists patients who owe money, largest balance first", async () => {
    const pid = await newPatient("Big Debtor");
    await invoice(pid, "99000");
    const res = await http().get("/api/v1/billing/balances").set(as("reception"));
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({ patient: { id: pid }, balance: "99000.00" });
  });
});
