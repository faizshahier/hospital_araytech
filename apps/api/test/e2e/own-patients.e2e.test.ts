/**
 * Doctors see only their own patients (patients.read_own) and write only on their own visits; patient
 * registration needs just a name in one script and sex, with father's name, department and doctor optional.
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
let branchId: string;
let specialtyId: string;
const dr: Record<"a" | "b", string> = { a: "", b: "" };
const pt: Record<"a" | "b" | "shared" | "scheduledOnly" | "none", string> = { a: "", b: "", shared: "", scheduledOnly: "", none: "" };
const visit: Record<"a" | "sharedA" | "sharedB", string> = { a: "", sharedA: "", sharedB: "" };
let medicineId: string;
const cookies: Record<string, string> = {};

const http = () => request(app.getHttpServer());
const as = (who: string) => ({ Cookie: cookies[who]! });
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

async function login(email: string) {
  const res = await http().post("/api/v1/auth/login").send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return ((res.headers["set-cookie"] as unknown as string[]) ?? []).map((c) => c.split(";")[0]).join("; ");
}

let slot = 0;
async function appointment(patientId: string, doctorId: string, status: "scheduled" | "confirmed" | "checked_in" | "completed" | "cancelled") {
  const startsAt = new Date(Date.now() + (30 + slot++) * 86_400_000);
  await prisma.appointment.create({ data: { clinicId, branchId, patientId, doctorId, startsAt, endsAt: new Date(startsAt.getTime() + 20 * 60_000), status } });
}

async function patient(name: string) {
  return (await prisma.patient.create({ data: { clinicId, patientCode: `${name.slice(0, 3)}-${run}-${slot++}`, nameLatin: name, sex: "male", estimatedAgeYears: 40 } })).id;
}

beforeAll(async () => {
  prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL });
  clinicId = (await prisma.clinic.create({ data: { name: "Own patients e2e", slug: `e2e-own-${run}` } })).id;
  branchId = (await prisma.clinicBranch.create({ data: { clinicId, name: "Main", isMain: true } })).id;
  await prisma.clinicSettings.create({ data: { clinicId, temperatureUnit: "C", letterhead: {} } });
  await prisma.permission.createMany({ data: ALL_PERMISSIONS.map((key) => ({ key, group: permissionGroup(key) })), skipDuplicates: true });
  const perms = new Map((await prisma.permission.findMany()).map((p) => [p.key, p.id]));
  const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
  const roles: Record<string, string> = {};
  for (const key of ["super_admin", "receptionist", "doctor"] as SystemRoleKey[]) {
    roles[key] = (
      await prisma.role.create({ data: { clinicId, key, name: key, permissions: { create: DEFAULT_ROLE_PERMISSIONS[key].map((k) => ({ permissionId: perms.get(k)! })) } } })
    ).id;
  }
  const users: Record<string, string> = {};
  for (const [short, role] of [
    ["admin", "super_admin"],
    ["reception", "receptionist"],
    ["doca", "doctor"],
    ["docb", "doctor"],
    ["docnone", "doctor"],
  ] as const) {
    users[short] = (
      await prisma.user.create({ data: { clinicId, email: `${short}-${run}@e2e.test`, fullName: short, passwordHash: hash, roles: { create: { roleId: roles[role]! } } } })
    ).id;
  }
  specialtyId = (await prisma.specialty.create({ data: { clinicId, key: `neuro_${run}`, name: { en: "Neurology", fa: "عصبی", ps: "عصبي" } } })).id;
  dr.a = (await prisma.doctor.create({ data: { clinicId, nameLatin: "Dr. Alpha", userId: users.doca, specialties: { create: { specialtyId, isPrimary: true } } } })).id;
  dr.b = (await prisma.doctor.create({ data: { clinicId, nameLatin: "Dr. Beta", nameLocal: { fa: "داکتر بتا" }, userId: users.docb } })).id;

  pt.a = await patient("Patient Alpha");
  pt.b = await patient("Patient Beta");
  pt.shared = await patient("Patient Shared");
  pt.scheduledOnly = await patient("Patient Waiting");
  pt.none = await patient("Patient Nobody");
  await appointment(pt.a, dr.a, "confirmed");
  await appointment(pt.b, dr.b, "completed");
  await appointment(pt.scheduledOnly, dr.a, "scheduled"); // not confirmed yet: not "my patient"
  await appointment(pt.none, dr.a, "cancelled");
  const newVisit = async (patientId: string, doctorId: string) =>
    (await prisma.patientVisit.create({ data: { clinicId, branchId, patientId, visitNo: `OP-${run}-${slot++}`, consultantDoctorId: doctorId } })).id;
  visit.a = await newVisit(pt.a, dr.a);
  visit.sharedA = await newVisit(pt.shared, dr.a);
  visit.sharedB = await newVisit(pt.shared, dr.b);
  medicineId = (await prisma.medicine.create({ data: { clinicId, dosageForm: "TAB", name: `PARA${run}`.toUpperCase(), strength: "500MG" } })).id;

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();
  for (const u of Object.keys(users)) cookies[u] = await login(`${u}-${run}@e2e.test`);
});

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

const rx = (visitId: string) => ({ visitId, items: [{ medicineId, frequency: "BID", route: "ORAL", durationValue: 3, durationUnit: "days", quantity: 6 }] });

describe("doctor sees only own patients", () => {
  it("lists and searches only patients who booked with the doctor or have their visit", async () => {
    const list = await http().get("/api/v1/patients?pageSize=100").set(as("doca"));
    expect(list.status).toBe(200);
    expect(ids(list.body.data).sort()).toEqual([pt.a, pt.shared].sort());

    const search = await http().get(`/api/v1/patients?q=${encodeURIComponent("Patient")}&pageSize=100`).set(as("docb"));
    expect(ids(search.body.data).sort()).toEqual([pt.b, pt.shared].sort());
  });

  it("answers 'not found' for anyone else's patient, everywhere", async () => {
    for (const id of [pt.b, pt.scheduledOnly, pt.none]) {
      expect((await http().get(`/api/v1/patients/${id}`).set(as("doca"))).status).toBe(404);
      expect((await http().get(`/api/v1/patients/${id}/medical`).set(as("doca"))).status).toBe(404);
      expect((await http().get(`/api/v1/patients/${id}/visits`).set(as("doca"))).status).toBe(404);
      expect((await http().patch(`/api/v1/patients/${id}`).set(as("doca")).send({ address: "Kabul" })).status).toBe(404);
    }
    expect((await http().get(`/api/v1/patients/${pt.a}`).set(as("doca"))).status).toBe(200);
  });

  it("a doctor without a doctor profile sees nobody", async () => {
    const list = await http().get("/api/v1/patients").set(as("docnone"));
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(0);
  });

  it("the visit queue shows only the doctor's own visits", async () => {
    const res = await http().get(`/api/v1/visits?doctorId=${dr.b}`).set(as("doca"));
    expect(res.status).toBe(200);
    expect(ids(res.body.data).sort()).toEqual([visit.a, visit.sharedA].sort());
  });

  it("counts only own patients on the dashboard", async () => {
    const res = await http().get("/api/v1/dashboard").set(as("doca"));
    expect(res.body.data.cards.patientsTotal).toBe(2);
  });

  it("admin and reception still see every patient", async () => {
    for (const who of ["admin", "reception"]) {
      const list = await http().get("/api/v1/patients?pageSize=100").set(as(who));
      expect(ids(list.body.data)).toEqual(expect.arrayContaining(Object.values(pt)));
    }
  });
});

describe("doctor writes only on own visits", () => {
  let rxB: string;

  it("writes a prescription on their own visit", async () => {
    const res = await http().post("/api/v1/prescriptions").set(as("doca")).send(rx(visit.sharedA));
    expect(res.status).toBe(201);
  });

  it("can read the other doctor's visit of a shared patient, read-only", async () => {
    const mine = await http().get(`/api/v1/visits/${visit.sharedA}`).set(as("doca"));
    expect(mine.body.data.canWrite).toBe(true);
    const theirs = await http().get(`/api/v1/visits/${visit.sharedB}`).set(as("doca"));
    expect(theirs.status).toBe(200);
    expect(theirs.body.data.canWrite).toBe(false);
  });

  it("refuses prescriptions, vitals and edits on another doctor's visit with a clear message", async () => {
    const res = await http().post("/api/v1/prescriptions").set(as("doca")).send(rx(visit.sharedB));
    expect(res.status).toBe(403);
    expect(res.body.error).toMatchObject({ code: "NOT_YOUR_PATIENT", message: "errors.medical.not_your_patient" });
    expect((await http().put(`/api/v1/visits/${visit.sharedB}/vitals`).set(as("doca")).send({ pulse: 70 })).status).toBe(403);
    expect((await http().patch(`/api/v1/visits/${visit.sharedB}`).set(as("doca")).send({ referringDoctorName: "Dr. X" })).status).toBe(403);

    const created = await http().post("/api/v1/prescriptions").set(as("docb")).send(rx(visit.sharedB));
    expect(created.status).toBe(201);
    rxB = created.body.data.id;
    const edit = await http().patch(`/api/v1/prescriptions/${rxB}`).set(as("doca")).send({ items: rx(visit.sharedB).items });
    expect(edit.status).toBe(403);
    // Reading and printing the shared patient's prescription is allowed.
    expect((await http().get(`/api/v1/prescriptions/${rxB}/print`).set(as("doca"))).status).toBe(200);
  });

  it("does not even reveal visits of patients that are not theirs", async () => {
    const visitB = (await prisma.patientVisit.create({ data: { clinicId, branchId, patientId: pt.b, visitNo: `OP-${run}-b`, consultantDoctorId: dr.b } })).id;
    expect((await http().get(`/api/v1/visits/${visitB}`).set(as("doca"))).status).toBe(404);
    expect((await http().post("/api/v1/prescriptions").set(as("doca")).send(rx(visitB))).status).toBe(404);
  });

  it("the administrator can still write on any visit (as the visit's doctor)", async () => {
    const res = await http().post("/api/v1/prescriptions").set(as("admin")).send(rx(visit.sharedB));
    expect(res.status).toBe(201);
    expect(res.body.data.doctor.id).toBe(dr.b);
  });
});

describe("patient registration fields", () => {
  it("needs only a name in one script and sex; father, department, doctor and age are optional", async () => {
    const res = await http().post("/api/v1/patients").set(as("reception")).send({ nameLocal: "احمد", sex: "male" });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ nameLatin: null, nameLocal: "احمد", ageYears: null });

    const none = await http().post("/api/v1/patients").set(as("reception")).send({ sex: "male" });
    expect(none.status).toBe(400);
    expect(none.body.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ path: "nameLocal", message: "validation.name_required" })]));
  });

  it("stores father's name, department and doctor and shows them on the profile", async () => {
    const res = await http()
      .post("/api/v1/patients")
      .set(as("reception"))
      .send({ nameLocal: "محمود", fatherName: "کریم", sex: "male", specialtyId, doctorId: dr.a, address: "کابل" });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ fatherName: "کریم", specialtyId, doctorId: dr.a });
    const profile = await http().get(`/api/v1/patients/${res.body.data.id}`).set(as("reception"));
    expect(profile.body.data.specialty).toMatchObject({ id: specialtyId, name: { en: "Neurology" } });
    expect(profile.body.data.doctor).toMatchObject({ id: dr.a, nameLatin: "Dr. Alpha" });

    // Choosing a doctor at registration alone does not give that doctor access: only a booking does.
    expect((await http().get(`/api/v1/patients/${res.body.data.id}`).set(as("doca"))).status).toBe(404);

    const bad = await http().post("/api/v1/patients").set(as("reception")).send({ nameLocal: "X", sex: "male", doctorId: randomUUID() });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details).toEqual([expect.objectContaining({ path: "doctorId", message: "validation.doctor_not_found" })]);
  });

  it("does not let an edit remove both names", async () => {
    const created = await http().post("/api/v1/patients").set(as("reception")).send({ nameLatin: "Only Latin", sex: "female" });
    const res = await http().patch(`/api/v1/patients/${created.body.data.id}`).set(as("reception")).send({ nameLatin: "" });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([expect.objectContaining({ path: "nameLocal", message: "validation.name_required" })]);
  });

  it("asks for the Latin name only when printing", async () => {
    const p = (await http().post("/api/v1/patients").set(as("reception")).send({ nameLocal: "نسیمه", sex: "female" })).body.data.id as string;
    await appointment(p, dr.a, "confirmed");
    const v = (await prisma.patientVisit.create({ data: { clinicId, branchId, patientId: p, visitNo: `OP-${run}-n`, consultantDoctorId: dr.a } })).id;
    const created = await http().post("/api/v1/prescriptions").set(as("doca")).send(rx(v));
    expect(created.status).toBe(201);
    const print = await http().get(`/api/v1/prescriptions/${created.body.data.id}/print`).set(as("doca"));
    expect(print.status).toBe(422);
    expect(print.body.error).toMatchObject({ code: "PRINT_NAME_REQUIRED", details: { patientId: p } });

    expect((await http().patch(`/api/v1/patients/${p}`).set(as("doca")).send({ nameLatin: "Nasima" })).status).toBe(200);
    const again = await http().get(`/api/v1/prescriptions/${created.body.data.id}/print`).set(as("doca"));
    expect(again.status).toBe(200);
    expect(again.body.data.patient.nameLatin).toBe("Nasima");
  });
});
