/**
 * Patients and appointments end to end against the TEST database: registration and search, double-booking
 * prevention (also under concurrency), schedule and time off, status flow with visit numbers, doctors seeing
 * only their own appointments, and confirming website requests.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import argon2 from "argon2";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, fromZonedWallTime, permissionGroup, toZonedWallTime, type SystemRoleKey } from "@arya-hms/shared";
import { createPrismaClient, type PrismaClient } from "@arya-hms/db";
import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/bootstrap";

const run = randomUUID().slice(0, 8);
const PASSWORD = "Test-Password-2026";
let app: NestExpressApplication;
let prisma: PrismaClient;
let clinicId: string;
const cookies: Record<string, string> = {};
let drA: string; // linked to the doctor user
let drB: string;

const http = () => request(app.getHttpServer());

/** UTC instant of a Kabul wall time `days` from today. */
function kabul(days: number, hour: number, minute = 0): string {
  const t = toZonedWallTime(new Date());
  const d = new Date(Date.UTC(t.year, t.month - 1, t.day + days));
  return fromZonedWallTime({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour, minute }).toISOString();
}

async function login(email: string) {
  const res = await http().post("/api/v1/auth/login").send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return ((res.headers["set-cookie"] as unknown as string[]) ?? []).map((c) => c.split(";")[0]).join("; ");
}

async function newPatient(as = "reception", name = "Test Patient") {
  const res = await http()
    .post("/api/v1/patients")
    .set("Cookie", cookies[as]!)
    .send({ nameLatin: name, sex: "male", estimatedAgeYears: 40, phone: `07${String(Date.now()).slice(-8)}` });
  expect(res.status).toBe(201);
  return res.body.data as { id: string; patientCode: string };
}

beforeAll(async () => {
  prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL });
  clinicId = (await prisma.clinic.create({ data: { name: "Clinic e2e", slug: `e2e-clinic-${run}` } })).id;
  const branch = await prisma.clinicBranch.create({ data: { clinicId, name: "Main", isMain: true } });
  await prisma.clinicSettings.create({ data: { clinicId } });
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
      await prisma.user.create({
        data: { clinicId, email: `${short}-${run}@e2e.test`, fullName: short, passwordHash: hash, roles: { create: { roleId: role.id } } },
      })
    ).id;
  }
  // Two doctors working every day 08:00–20:00, 20-minute slots.
  const everyDay = (doctorId: string) =>
    Array.from({ length: 7 }, (_, weekday) => ({ clinicId, branchId: branch.id, doctorId, weekday, startMinute: 480, endMinute: 1200, slotMinutes: 20 }));
  drA = (await prisma.doctor.create({ data: { clinicId, nameLatin: "Dr. A", userId: users.doctor } })).id;
  drB = (await prisma.doctor.create({ data: { clinicId, nameLatin: "Dr. B" } })).id;
  await prisma.doctorWeeklySchedule.createMany({ data: [...everyDay(drA), ...everyDay(drB)] });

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

describe("patients", () => {
  it("registers with a sequential patient code and finds patients by name, Dari name, phone or code", async () => {
    const res = await http()
      .post("/api/v1/patients")
      .set("Cookie", cookies.reception!)
      .send({ title: "mr", nameLatin: "Karim Wardak", nameLocal: "کریم وردک", sex: "male", dateOfBirth: "1980-05-01", phone: "۰۷۸۹ ۱۱۱ ۲۲۲", nationalId: "1400-0101-12345" });
    expect(res.status).toBe(201);
    const p = res.body.data;
    expect(p.patientCode).toMatch(/^P\d{5}$/);
    expect(p.phone).toBe("+93789111222");

    for (const q of ["karim", "وردک", "0789111222", p.patientCode]) {
      const found = await http().get(`/api/v1/patients?q=${encodeURIComponent(q)}`).set("Cookie", cookies.reception!);
      expect(found.body.data.map((x: { id: string }) => x.id)).toContain(p.id);
    }

    const profile = await http().get(`/api/v1/patients/${p.id}`).set("Cookie", cookies.reception!);
    expect(profile.body.data.nationalId).toBe("1400-0101-12345");
    expect(profile.body.data.balance).toEqual({ totalInvoiced: "0.00", totalPaid: "0.00", balance: "0.00" }); // reception may read payments
    const stored = await prisma.patient.findUnique({ where: { id: p.id } });
    expect(stored?.nationalIdEnc).not.toContain("1400"); // encrypted at rest
  });

  it("accepts only Latin letters in the Latin name", async () => {
    const res = await http().post("/api/v1/patients").set("Cookie", cookies.reception!).send({ nameLatin: "کریم", sex: "male" });
    expect(res.status).toBe(400);
    const messages = res.body.error.details.map((d: { message: string }) => d.message);
    expect(messages).toEqual(expect.arrayContaining(["validation.latin_only"]));
  });

  it("lets the doctor edit but not register or delete; accountant only reads", async () => {
    const p = await newPatient();
    // Doctors see only their own patients: not found until the patient books with them.
    expect((await http().patch(`/api/v1/patients/${p.id}`).set("Cookie", cookies.doctor!).send({ address: "Kabul" })).status).toBe(404);
    const branchId = (await prisma.clinicBranch.findFirstOrThrow({ where: { clinicId } })).id;
    const startsAt = new Date(Date.now() + 40 * 86_400_000);
    await prisma.appointment.create({
      data: { clinicId, branchId, patientId: p.id, doctorId: drA, startsAt, endsAt: new Date(startsAt.getTime() + 20 * 60_000), status: "confirmed" },
    });
    expect((await http().patch(`/api/v1/patients/${p.id}`).set("Cookie", cookies.doctor!).send({ address: "Kabul" })).status).toBe(200);
    expect((await http().post("/api/v1/patients").set("Cookie", cookies.doctor!).send({ nameLatin: "X Y", sex: "male", estimatedAgeYears: 3 })).status).toBe(403);
    expect((await http().delete(`/api/v1/patients/${p.id}`).set("Cookie", cookies.reception!)).status).toBe(403);
    expect((await http().get(`/api/v1/patients/${p.id}`).set("Cookie", cookies.accountant!)).status).toBe(200);
    expect((await http().patch(`/api/v1/patients/${p.id}`).set("Cookie", cookies.accountant!).send({ address: "x" })).status).toBe(403);
  });

  it("stores documents privately and hands out short-lived links", async () => {
    const p = await newPatient();
    const up = await http()
      .post(`/api/v1/patients/${p.id}/documents`)
      .set("Cookie", cookies.reception!)
      .field("kind", "imaging")
      .field("title", "MRI report")
      .attach("file", Buffer.from("%PDF-1.4\n%test document\n"), { filename: "mri.pdf", contentType: "application/pdf" });
    expect(up.status).toBe(201);
    const link = await http().get(`/api/v1/patients/${p.id}/documents/${up.body.data.id}/url`).set("Cookie", cookies.reception!);
    expect(link.body.data.url).toMatch(/X-Amz-Signature=/);
    expect(link.body.data.url).toMatch(/X-Amz-Expires=300/);
    const bad = await http()
      .post(`/api/v1/patients/${p.id}/documents`)
      .set("Cookie", cookies.reception!)
      .attach("file", Buffer.from("MZ this is not a document"), { filename: "x.pdf", contentType: "application/pdf" });
    expect(bad.status).toBe(400);
  });
});

describe("appointments", () => {
  it("prevents double booking, also when five desks book the same slot at once", async () => {
    const p = await newPatient();
    const startsAt = kabul(2, 9);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => http().post("/api/v1/appointments").set("Cookie", cookies.reception!).send({ patientId: p.id, doctorId: drA, startsAt })),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    const refused = results.filter((r) => r.status !== 201);
    expect(refused.every((r) => r.status === 409 && r.body.error.code === "APPOINTMENT_CONFLICT")).toBe(true);
    // Another doctor at the same time is fine
    expect((await http().post("/api/v1/appointments").set("Cookie", cookies.reception!).send({ patientId: p.id, doctorId: drB, startsAt })).status).toBe(201);
  });

  it("respects working hours, time off and the past", async () => {
    const p = await newPatient();
    const outside = await http().post("/api/v1/appointments").set("Cookie", cookies.reception!).send({ patientId: p.id, doctorId: drA, startsAt: kabul(3, 22) });
    expect(outside.body.error.code).toBe("OUTSIDE_SCHEDULE");
    const past = await http().post("/api/v1/appointments").set("Cookie", cookies.reception!).send({ patientId: p.id, doctorId: drA, startsAt: kabul(-2, 10) });
    expect(past.body.error.code).toBe("APPOINTMENT_IN_PAST");
    const off = await http().post(`/api/v1/doctors/${drA}/time-off`).set("Cookie", cookies.reception!).send({ startsAt: kabul(4, 8), endsAt: kabul(4, 20), reason: "Conference" });
    expect(off.status).toBe(201);
    const blocked = await http().post("/api/v1/appointments").set("Cookie", cookies.reception!).send({ patientId: p.id, doctorId: drA, startsAt: kabul(4, 10) });
    expect(blocked.body.error.code).toBe("DOCTOR_TIME_OFF");
    const slots = await http().get(`/api/v1/doctors/slots?doctorId=${drA}&date=${kabul(4, 12).slice(0, 10)}`).set("Cookie", cookies.reception!);
    expect(slots.body.data.every((s: { available: boolean }) => !s.available)).toBe(true);
  });

  it("checks in (visit number), completes, and refuses invalid changes", async () => {
    const p = await newPatient();
    const appt = (await http().post("/api/v1/appointments").set("Cookie", cookies.reception!).send({ patientId: p.id, doctorId: drA, startsAt: kabul(5, 9) })).body.data;
    const checkIn = await http().post(`/api/v1/appointments/${appt.id}/status`).set("Cookie", cookies.reception!).send({ status: "checked_in" });
    expect(checkIn.body.data.visitNo).toMatch(/^OP\d{5}$/);
    const done = await http().post(`/api/v1/appointments/${appt.id}/status`).set("Cookie", cookies.doctor!).send({ status: "completed" });
    expect(done.body.data.status).toBe("completed");
    const again = await http().post(`/api/v1/appointments/${appt.id}/status`).set("Cookie", cookies.reception!).send({ status: "cancelled", reason: "x" });
    expect(again.body.error.code).toBe("INVALID_TRANSITION");
    const detail = await http().get(`/api/v1/appointments/${appt.id}`).set("Cookie", cookies.reception!);
    expect(detail.body.data.history.map((h: { to: string }) => h.to)).toEqual(["scheduled", "checked_in", "completed"]);
  });

  it("frees the slot when cancelled and lets reception reschedule", async () => {
    const p = await newPatient();
    const startsAt = kabul(6, 11);
    const a = (await http().post("/api/v1/appointments").set("Cookie", cookies.reception!).send({ patientId: p.id, doctorId: drA, startsAt })).body.data;
    const b = (await http().post("/api/v1/appointments").set("Cookie", cookies.reception!).send({ patientId: p.id, doctorId: drA, startsAt: kabul(6, 12) })).body.data;
    // Moving b onto a's slot is refused…
    expect((await http().patch(`/api/v1/appointments/${b.id}/reschedule`).set("Cookie", cookies.reception!).send({ startsAt })).status).toBe(409);
    // …until a is cancelled.
    expect((await http().post(`/api/v1/appointments/${a.id}/status`).set("Cookie", cookies.reception!).send({ status: "cancelled" })).status).toBe(400); // reason required
    await http().post(`/api/v1/appointments/${a.id}/status`).set("Cookie", cookies.reception!).send({ status: "cancelled", reason: "Patient asked" });
    const moved = await http().patch(`/api/v1/appointments/${b.id}/reschedule`).set("Cookie", cookies.reception!).send({ startsAt });
    expect(moved.status).toBe(200);
    expect(moved.body.data.startsAt).toBe(startsAt);
  });

  it("shows doctors only their own appointments", async () => {
    const p = await newPatient();
    const mine = (await http().post("/api/v1/appointments").set("Cookie", cookies.reception!).send({ patientId: p.id, doctorId: drA, startsAt: kabul(7, 9) })).body.data;
    const other = (await http().post("/api/v1/appointments").set("Cookie", cookies.reception!).send({ patientId: p.id, doctorId: drB, startsAt: kabul(7, 9) })).body.data;
    const list = await http().get(`/api/v1/appointments?from=${kabul(7, 0)}&to=${kabul(8, 0)}`).set("Cookie", cookies.doctor!);
    const ids = list.body.data.map((x: { id: string }) => x.id);
    expect(ids).toContain(mine.id);
    expect(ids).not.toContain(other.id);
    expect((await http().get(`/api/v1/appointments/${other.id}`).set("Cookie", cookies.doctor!)).status).toBe(404);
    expect((await http().post("/api/v1/appointments").set("Cookie", cookies.doctor!).send({ patientId: p.id, doctorId: drA, startsAt: kabul(7, 10) })).status).toBe(403);
  });
});

describe("website requests", () => {
  it("confirms a request for a new patient in one step and refuses handling it twice", async () => {
    const req = await prisma.appointmentRequest.create({
      data: { clinicId, requestNo: `WR-${run}-1`, fullName: "Visitor From Web", phone: "+93700000111", locale: "fa" },
    });
    const body = { newPatient: { nameLatin: "Visitor From Web", sex: "female", estimatedAgeYears: 33, phone: "0700000111" }, doctorId: drB, startsAt: kabul(9, 10) };
    const res = await http().post(`/api/v1/appointment-requests/${req.id}/confirm`).set("Cookie", cookies.reception!).send(body);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ source: "website", requestNo: `WR-${run}-1`, status: "scheduled" });
    const again = await http().post(`/api/v1/appointment-requests/${req.id}/confirm`).set("Cookie", cookies.reception!).send({ ...body, startsAt: kabul(9, 11) });
    expect(again.body.error.code).toBe("REQUEST_ALREADY_HANDLED");
  });

  it("rolls the confirmation back when the slot is taken", async () => {
    const p = await newPatient();
    const startsAt = kabul(10, 10);
    await http().post("/api/v1/appointments").set("Cookie", cookies.reception!).send({ patientId: p.id, doctorId: drB, startsAt });
    const req = await prisma.appointmentRequest.create({ data: { clinicId, requestNo: `WR-${run}-2`, fullName: "Second Visitor", phone: "+93700000222" } });
    const before = await prisma.patient.count({ where: { clinicId } });
    const res = await http()
      .post(`/api/v1/appointment-requests/${req.id}/confirm`)
      .set("Cookie", cookies.reception!)
      .send({ newPatient: { nameLatin: "Second Visitor", sex: "male", estimatedAgeYears: 50 }, doctorId: drB, startsAt });
    expect(res.status).toBe(409);
    expect((await prisma.appointmentRequest.findUnique({ where: { id: req.id } }))?.status).toBe("pending");
    expect(await prisma.patient.count({ where: { clinicId } })).toBe(before); // no half-registered patient
  });

  it("rejects with a reason", async () => {
    const req = await prisma.appointmentRequest.create({ data: { clinicId, requestNo: `WR-${run}-3`, fullName: "Third", phone: "+93700000333" } });
    expect((await http().post(`/api/v1/appointment-requests/${req.id}/reject`).set("Cookie", cookies.reception!).send({ reason: "Duplicate" })).status).toBe(200);
    expect((await prisma.appointmentRequest.findUnique({ where: { id: req.id } }))?.rejectionReason).toBe("Duplicate");
  });
});
