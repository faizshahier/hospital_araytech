/**
 * Doctors and clinic services end to end: profiles with specialties and per-doctor prices, archive vs delete,
 * the public doctor pages (never phone or address), free times, and website booking with a chosen doctor.
 */
import "reflect-metadata";
import { run } from "./doctors-env";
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

const PASSWORD = "Test-Password-2026";
let app: NestExpressApplication;
let prisma: PrismaClient;
let clinicId: string;
const cookies: Record<string, string> = {};

const http = () => request(app.getHttpServer());
const as = (who: string) => ({ Cookie: cookies[who]! });

/** A Kabul calendar date some days ahead, and the UTC instant of a Kabul wall time on it (Kabul is UTC+4:30). */
const day = (ahead: number) => new Date(Date.now() + 4.5 * 3_600_000 + ahead * 86_400_000).toISOString().slice(0, 10);
const kabul = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+04:30`).toISOString();

let phoneCounter = 0;
const phone = () => `0700${String(Date.now() % 100_000).padStart(5, "0")}${phoneCounter++ % 10}`;

async function login(email: string) {
  const res = await http().post("/api/v1/auth/login").send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return ((res.headers["set-cookie"] as unknown as string[]) ?? []).map((c) => c.split(";")[0]).join("; ");
}

beforeAll(async () => {
  prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL });
  clinicId = (await prisma.clinic.create({ data: { name: "Doctors e2e", slug: process.env.PUBLIC_CLINIC_SLUG! } })).id;
  await prisma.clinicBranch.create({ data: { clinicId, name: "Main", isMain: true } });
  await prisma.clinicSettings.create({ data: { clinicId } });
  await prisma.permission.createMany({ data: ALL_PERMISSIONS.map((key) => ({ key, group: permissionGroup(key) })), skipDuplicates: true });
  const perms = new Map((await prisma.permission.findMany()).map((p) => [p.key, p.id]));
  const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
  for (const key of ["super_admin", "receptionist", "doctor"] as SystemRoleKey[]) {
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
  for (const u of ["admin", "reception", "doctor"]) cookies[u] = await login(`${u}-${run}@e2e.test`);
});

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

const doctorBody = (over: Record<string, unknown> = {}) => ({
  nameLatin: "Dr. Sample Person",
  nameLocal: { fa: "داکتر نمونه", ps: "ډاکټر بېلګه" },
  professionalTitle: { en: "General Practitioner", fa: "داکتر عمومی", ps: "" },
  phone: "0700123456",
  address: "Staff-only address",
  bio: { en: "Sees adults and children.", fa: "", ps: "" },
  qualifications: { en: "MD", fa: "", ps: "" },
  experienceYears: 7,
  ...over,
});

let specialtyId: string;
let consult: { id: string };
let longVisit: { id: string };
let doctorId: string;
let otherDoctorId: string;
const date = day(3);

describe("services and specialties", () => {
  it("only service managers change services; staff who book can read them", async () => {
    const body = { code: "cons", name: "Consultation", nameLocal: { fa: "مشوره", ps: "مشوره" }, category: "Visits", price: "500", durationMinutes: null };
    expect((await http().post("/api/v1/services").set(as("reception")).send(body)).status).toBe(403);
    const res = await http().post("/api/v1/services").set(as("admin")).send(body);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ code: "CONS", price: "500.00", durationMinutes: null, isActive: true, doctors: [] });
    consult = res.body.data;

    const long = await http().post("/api/v1/services").set(as("admin")).send({ code: "LONG", name: "Long visit", category: "Visits", price: "900", durationMinutes: 60 });
    expect(long.status).toBe(201);
    longVisit = long.body.data;

    const bad = await http().post("/api/v1/services").set(as("admin")).send({ code: "X1", name: "Bad", price: "1", durationMinutes: 2 });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.map((d: { path: string }) => d.path)).toContain("durationMinutes");

    const list = await http().get("/api/v1/services?category=Visits").set(as("reception"));
    expect(list.status).toBe(200);
    expect(list.body.data.map((s: { code: string }) => s.code).sort()).toEqual(["CONS", "LONG"]);
    expect((await http().get("/api/v1/services/categories").set(as("reception"))).body.data).toEqual(["Visits"]);
  });

  it("creates specialties with a key from the English name", async () => {
    const res = await http().post("/api/v1/doctors/specialties").set(as("admin")).send({ name: { en: "Family Medicine", fa: "طب فامیلی", ps: "" } });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ key: "family_medicine", doctorCount: 0 });
    specialtyId = res.body.data.id;
    expect((await http().post("/api/v1/doctors/specialties").set(as("reception")).send({ name: { en: "Other" } })).status).toBe(403);
  });
});

describe("doctors", () => {
  it("adds a doctor with specialties, services and an own price", async () => {
    expect((await http().post("/api/v1/doctors").set(as("reception")).send(doctorBody())).status).toBe(403);

    const res = await http()
      .post("/api/v1/doctors")
      .set(as("admin"))
      .send(doctorBody({ specialtyIds: [specialtyId], services: [{ serviceId: consult.id, price: "650" }, { serviceId: longVisit.id, price: null }] }));
    expect(res.status).toBe(201);
    const d = res.body.data;
    doctorId = d.id;
    expect(d).toMatchObject({ slug: "dr-sample-person", experienceYears: 7, specialtyIds: [specialtyId], isActive: true, showOnWebsite: true, onlineBooking: true });
    expect(d.services.find((s: { serviceId: string }) => s.serviceId === consult.id)).toMatchObject({ price: "650.00", defaultPrice: "500.00" });

    // The service now lists the doctor with the own price.
    const svc = await http().get(`/api/v1/services/${consult.id}`).set(as("reception"));
    expect(svc.body.data.doctors).toEqual([expect.objectContaining({ id: doctorId, price: "650.00" })]);
    // A second doctor with the same name gets a numbered web address.
    const twin = await http().post("/api/v1/doctors").set(as("admin")).send(doctorBody({ phone: null, address: null }));
    expect(twin.status).toBe(201);
    expect(twin.body.data.slug).toBe("dr-sample-person-2");
    otherDoctorId = twin.body.data.id;
  });

  it("rejects unknown specialties, services and a taken web address", async () => {
    const bad = await http()
      .post("/api/v1/doctors")
      .set(as("admin"))
      .send(doctorBody({ specialtyIds: [randomUUID()], services: [{ serviceId: randomUUID(), price: null }] }));
    expect(bad.status).toBe(400);
    const paths = bad.body.error.details.map((x: { path: string }) => x.path);
    expect(paths).toEqual(expect.arrayContaining(["specialtyIds", "services"]));

    const taken = await http().put(`/api/v1/doctors/${otherDoctorId}`).set(as("admin")).send(doctorBody({ slug: "dr-sample-person" }));
    expect(taken.status).toBe(409);
  });

  it("searches, filters and pages the list", async () => {
    const all = await http().get("/api/v1/doctors/search?pageSize=1").set(as("reception"));
    expect(all.status).toBe(200);
    expect(all.body.meta).toMatchObject({ total: 2, totalPages: 2 });
    const bySpecialty = await http().get(`/api/v1/doctors/search?specialtyId=${specialtyId}`).set(as("reception"));
    expect(bySpecialty.body.data.map((x: { id: string }) => x.id)).toEqual([doctorId]);
    const byName = await http().get("/api/v1/doctors/search?q=sample").set(as("doctor"));
    expect(byName.body.data).toHaveLength(2);
    // No working hours yet: nobody is available today.
    const available = await http().get("/api/v1/doctors/search?status=available").set(as("reception"));
    expect(available.body.data).toHaveLength(0);
  });

  it("sets working hours and shows free times that fit the service", async () => {
    const blocks = Array.from({ length: 7 }, (_, weekday) => ({ weekday, startMinute: 8 * 60, endMinute: 12 * 60, slotMinutes: 30 }));
    expect((await http().put(`/api/v1/doctors/${doctorId}/schedule`).set(as("admin")).send({ blocks })).status).toBe(200);

    const plain = await http().get(`/api/v1/doctors/slots?doctorId=${doctorId}&date=${date}`).set(as("reception"));
    expect(plain.status).toBe(200);
    expect(plain.body.data.some((s: { startsAt: string }) => s.startsAt === kabul(date, "11:30"))).toBe(true);
    // A 60-minute service cannot start at 11:30 when the day ends at 12:00.
    const long = await http().get(`/api/v1/doctors/slots?doctorId=${doctorId}&date=${date}&serviceId=${longVisit.id}`).set(as("reception"));
    const starts = long.body.data.filter((s: { available: boolean }) => s.available).map((s: { startsAt: string }) => s.startsAt);
    expect(starts).toContain(kabul(date, "11:00"));
    expect(starts).not.toContain(kabul(date, "11:30"));
  });
});

describe("public doctor pages", () => {
  it("lists website doctors without phone or address", async () => {
    const res = await http().get("/api/v1/public/doctors?locale=fa");
    expect(res.status).toBe(200);
    const d = res.body.data.find((x: { id: string }) => x.id === doctorId);
    expect(d).toMatchObject({ slug: "dr-sample-person", name: "داکتر نمونه", title: "داکتر عمومی", specialties: ["طب فامیلی"], onlineBooking: true });
    expect(d.schedule).toHaveLength(7);
    expect(JSON.stringify(res.body)).not.toContain("0700123456");
    expect(JSON.stringify(res.body)).not.toContain("Staff-only address");

    const one = await http().get("/api/v1/public/doctors/DR-SAMPLE-PERSON?locale=en");
    expect(one.status).toBe(200);
    expect(one.body.data).toMatchObject({ name: "Dr. Sample Person", bio: "Sees adults and children.", experienceYears: 7 });
    expect(one.body.data).not.toHaveProperty("phone");
    expect(one.body.data).not.toHaveProperty("address");
  });

  it("hides doctors that are not shown on the website", async () => {
    expect((await http().put(`/api/v1/doctors/${otherDoctorId}`).set(as("admin")).send(doctorBody({ phone: null, address: null, showOnWebsite: false }))).status).toBe(200);
    const list = (await http().get("/api/v1/public/doctors?locale=en")).body.data;
    expect(list.map((x: { id: string }) => x.id)).not.toContain(otherDoctorId);
    expect((await http().get("/api/v1/public/doctors/dr-sample-person-2?locale=en")).status).toBe(404);
    expect((await http().get(`/api/v1/public/doctors/${otherDoctorId}/slots?date=${date}`)).status).toBe(404);
  });

  it("offers only free times, in Kabul time", async () => {
    const res = await http().get(`/api/v1/public/doctors/${doctorId}/slots?date=${date}&serviceId=${longVisit.id}`);
    expect(res.status).toBe(200);
    const times = res.body.data.map((s: { time: string }) => s.time);
    expect(times[0]).toBe("08:00");
    expect(times).toContain("11:00");
    expect(times).not.toContain("11:30");
  });
});

describe("website booking with a doctor", () => {
  let requestId: string;

  const book = (body: Record<string, unknown>) =>
    http().post("/api/v1/public/appointment-requests").send({ fullName: "Test Visitor", phone: phone(), elapsedMs: 9000, locale: "fa", ...body });

  it("stores the chosen doctor, service and time", async () => {
    const res = await book({ doctorId, serviceId: consult.id, preferredDate: date, preferredTime: "08:30" });
    expect(res.status).toBe(201);
    const row = await prisma.appointmentRequest.findFirst({ where: { clinicId, requestNo: res.body.data.requestNo } });
    expect(row).toMatchObject({ doctorId, serviceId: consult.id, preferredTime: "08:30" });
    requestId = row!.id;

    const inbox = await http().get("/api/v1/appointment-requests?status=pending").set(as("reception"));
    expect(inbox.body.data.find((r: { id: string }) => r.id === requestId)).toMatchObject({ doctor: { id: doctorId }, service: { id: consult.id } });
  });

  it("refuses a time outside the doctor's hours, a service the doctor does not give and a hidden doctor", async () => {
    const outside = await book({ doctorId, preferredDate: date, preferredTime: "13:00" });
    expect(outside.status).toBe(409);
    expect(outside.body.error.message).toBe("errors.appointments.slot_taken");

    const other = await http().post("/api/v1/services").set(as("admin")).send({ code: "XRAY", name: "X-ray", price: "300", doctors: [{ doctorId: otherDoctorId, price: null }] });
    expect(other.status).toBe(201);
    const notOffered = await book({ doctorId, serviceId: other.body.data.id });
    expect(notOffered.status).toBe(400);
    expect(notOffered.body.error.details.map((d: { path: string }) => d.path)).toContain("serviceId");

    expect((await book({ doctorId: otherDoctorId })).status).toBe(400);
  });

  it("reception confirms with the service, and the time is no longer free", async () => {
    const res = await http()
      .post(`/api/v1/appointment-requests/${requestId}/confirm`)
      .set(as("reception"))
      .send({ doctorId, serviceId: consult.id, startsAt: kabul(date, "08:30"), newPatient: { nameLatin: "Test Visitor", phone: phone(), sex: "female", estimatedAgeYears: 30 } });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ doctor: { id: doctorId }, service: { id: consult.id } });

    const free = (await http().get(`/api/v1/public/doctors/${doctorId}/slots?date=${date}`)).body.data.map((s: { time: string }) => s.time);
    expect(free).not.toContain("08:30");
    const again = await book({ doctorId, preferredDate: date, preferredTime: "08:30" });
    expect(again.status).toBe(409);
  });
});

describe("archive or delete", () => {
  it("archives a used service and deletes an unused one", async () => {
    const used = await http().delete(`/api/v1/services/${consult.id}`).set(as("admin"));
    expect(used.status).toBe(200);
    expect(used.body.data).toEqual({ mode: "archived" });
    expect((await http().get(`/api/v1/services/${consult.id}`).set(as("admin"))).status).toBe(404);

    const unused = await http().post("/api/v1/services").set(as("admin")).send({ code: "TMP", name: "Temporary", price: "10" });
    const gone = await http().delete(`/api/v1/services/${unused.body.data.id}`).set(as("admin"));
    expect(gone.body.data).toEqual({ mode: "deleted" });
    // A deleted service frees its code at once.
    expect((await http().post("/api/v1/services").set(as("admin")).send({ code: "TMP", name: "Temporary", price: "10" })).status).toBe(201);
  });

  it("archives a doctor with appointments and deletes one without", async () => {
    expect((await http().delete(`/api/v1/doctors/${doctorId}`).set(as("reception"))).status).toBe(403);
    const archived = await http().delete(`/api/v1/doctors/${doctorId}`).set(as("admin"));
    expect(archived.body.data).toEqual({ mode: "archived" });
    const row = await prisma.doctor.findUnique({ where: { id: doctorId } });
    expect(row).toMatchObject({ isActive: false, userId: null });
    expect(row?.deletedAt).not.toBeNull();
    expect((await http().get(`/api/v1/doctors/${doctorId}`).set(as("admin"))).status).toBe(404);
    expect((await http().get("/api/v1/public/doctors?locale=en")).body.data.map((x: { id: string }) => x.id)).not.toContain(doctorId);
    // History keeps the doctor's name on the appointment.
    expect(await prisma.appointment.count({ where: { doctorId } })).toBe(1);

    const deleted = await http().delete(`/api/v1/doctors/${otherDoctorId}`).set(as("admin"));
    expect(deleted.body.data).toEqual({ mode: "deleted" });
    expect(await prisma.doctor.findUnique({ where: { id: otherDoctorId } })).toBeNull();
  });
});
