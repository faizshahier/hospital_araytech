/**
 * Phase 8 end to end: clinic settings, staff notifications, the audit interceptor (field names only, never values)
 * and the audit-log viewer.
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
const users: Record<string, string> = {};
const cookies: Record<string, string> = {};

const http = () => request(app.getHttpServer());
const as = (who: string) => ({ Cookie: cookies[who]! });

async function login(email: string) {
  const res = await http().post("/api/v1/auth/login").send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return ((res.headers["set-cookie"] as unknown as string[]) ?? []).map((c) => c.split(";")[0]).join("; ");
}

beforeAll(async () => {
  prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL });
  clinicId = (await prisma.clinic.create({ data: { name: "Admin e2e", slug: `e2e-admin-${run}` } })).id;
  await prisma.clinicBranch.create({ data: { clinicId, name: "Main", isMain: true } });
  await prisma.clinicSettings.create({ data: { clinicId } });
  cash = (await prisma.paymentMethod.create({ data: { clinicId, key: "cash", printLabel: "CASH", name: { en: "Cash" } } })).id;
  await prisma.permission.createMany({ data: ALL_PERMISSIONS.map((key) => ({ key, group: permissionGroup(key) })), skipDuplicates: true });
  const perms = new Map((await prisma.permission.findMany()).map((p) => [p.key, p.id]));
  const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
  for (const key of ["super_admin", "receptionist", "doctor", "accountant"] as SystemRoleKey[]) {
    const role = await prisma.role.create({
      data: { clinicId, key, name: key, permissions: { create: DEFAULT_ROLE_PERMISSIONS[key].map((k) => ({ permissionId: perms.get(k)! })) } },
    });
    const short = key === "super_admin" ? "admin" : key === "receptionist" ? "reception" : key;
    users[short] = (await prisma.user.create({ data: { clinicId, email: `${short}-${run}@e2e.test`, fullName: short, passwordHash: hash, roles: { create: { roleId: role.id } } } })).id;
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

describe("clinic settings", () => {
  it("lets only settings managers read and change the clinic profile", async () => {
    expect((await http().get("/api/v1/settings/clinic").set(as("reception"))).status).toBe(403);
    const current = (await http().get("/api/v1/settings/clinic").set(as("admin"))).body.data;
    expect(current).toMatchObject({ clinicName: "Admin e2e", temperatureUnit: "F", patientCodePrefix: "P" });

    const bad = await http()
      .put("/api/v1/settings/clinic")
      .set(as("admin"))
      .send({ ...current, patientCodePrefix: "p-1", letterhead: { ...current.letterhead, email: "not-an-email" } });
    expect(bad.status).toBe(400);
    const paths = bad.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["patientCodePrefix", "letterhead.email"]));

    const res = await http()
      .put("/api/v1/settings/clinic")
      .set(as("admin"))
      .send({ ...current, clinicName: "Test Clinic", temperatureUnit: "C", visitNoPrefix: "opd", letterhead: { ...current.letterhead, doctorNameEn: "Dr. Test", phones: ["+93700111222"] } });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ clinicName: "Test Clinic", temperatureUnit: "C", visitNoPrefix: "OPD", letterhead: { doctorNameEn: "Dr. Test", phones: ["+93700111222"] } });
  });

  it("lets doctor managers rename a doctor in three languages", async () => {
    const doctor = await prisma.doctor.create({ data: { clinicId, nameLatin: "Clinic Doctor", nameLocal: { fa: "داکتر کلینیک" } } });
    const body = {
      nameLatin: "  Dr. Test Name ",
      nameLocal: { fa: "داکتر آزمایشی", ps: "ازمایښتي ډاکټر" },
      professionalTitle: { en: "Consultant Neurosurgeon", fa: "متخصص جراحی مغز و اعصاب", ps: "" },
    };
    expect((await http().put(`/api/v1/doctors/${doctor.id}`).set(as("reception")).send(body)).status).toBe(403);
    expect((await http().put(`/api/v1/doctors/${doctor.id}`).set(as("doctor")).send(body)).status).toBe(403);

    const bad = await http().put(`/api/v1/doctors/${doctor.id}`).set(as("admin")).send({ ...body, nameLatin: "x" });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.map((d: { path: string }) => d.path)).toContain("nameLatin");

    const res = await http().put(`/api/v1/doctors/${doctor.id}`).set(as("admin")).send(body);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: doctor.id, nameLatin: "Dr. Test Name", nameLocal: { fa: "داکتر آزمایشی", ps: "ازمایښتي ډاکټر" }, professionalTitle: { en: "Consultant Neurosurgeon" } });
    const listed = (await http().get("/api/v1/doctors").set(as("reception"))).body.data;
    expect(listed.find((d: { id: string }) => d.id === doctor.id)?.nameLatin).toBe("Dr. Test Name");

    expect((await http().put(`/api/v1/doctors/${randomUUID()}`).set(as("admin")).send(body)).status).toBe(404);
  });
});

describe("notifications", () => {
  it("tells the accountant about payments, but not the person who took the money", async () => {
    const patient = await prisma.patient.create({ data: { clinicId, patientCode: `N-${run}`, nameLatin: "Notify Patient", sex: "male" } });
    const pay = await http().post("/api/v1/payments").set(as("reception")).send({ patientId: patient.id, paymentMethodId: cash, amount: "250" });
    expect(pay.status).toBe(201);

    const acc = (await http().get("/api/v1/notifications").set(as("accountant"))).body.data;
    expect(acc.unread).toBeGreaterThanOrEqual(1);
    expect(acc.items[0]).toMatchObject({ type: "payment.received", params: { amount: "250.00" }, entityId: pay.body.data.id });
    const rec = (await http().get("/api/v1/notifications").set(as("reception"))).body.data;
    expect(rec.items.find((n: { type: string }) => n.type === "payment.received")).toBeUndefined();

    const marked = await http().post("/api/v1/notifications/read").set(as("accountant")).send({ all: true });
    expect(marked.body.data.marked).toBeGreaterThanOrEqual(1);
    expect((await http().get("/api/v1/notifications").set(as("accountant"))).body.data.unread).toBe(0);
  });
});

describe("audit", () => {
  it("records every change with field names only, and shows it to auditors", async () => {
    const res = await http()
      .post("/api/v1/patients")
      .set(as("reception"))
      .send({ nameLatin: "Audit Person", sex: "female", estimatedAgeYears: 33, phone: "0700 555 777", nationalId: "1400-0101-99999" });
    expect(res.status).toBe(201);
    const row = await prisma.auditLog.findFirst({ where: { clinicId, entityType: "patients", action: "create", entityId: res.body.data.id } });
    expect(row).toBeTruthy();
    expect(row!.actorId).toBe(users.reception);
    const after = JSON.stringify(row!.after);
    expect(after).toContain("nameLatin");
    expect(after).not.toContain("Audit Person");
    expect(after).not.toContain("nationalId"); // secret field names are left out too
    expect(after).not.toContain("1400");

    expect((await http().get("/api/v1/audit").set(as("accountant"))).status).toBe(403);
    const list = await http().get(`/api/v1/audit?entityType=patients&action=create`).set(as("admin"));
    expect(list.status).toBe(200);
    expect(list.body.data[0]).toMatchObject({ action: "create", entityType: "patients", actor: "reception" });
    const activity = await http().get("/api/v1/audit?source=activity&action=auth.").set(as("admin"));
    expect(activity.body.data.length).toBeGreaterThan(0);
    expect(activity.body.data[0].action).toMatch(/^auth\./);
  });
});
