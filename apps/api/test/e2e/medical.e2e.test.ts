/**
 * Medical records end to end against the TEST database: doctor-only access, medicine catalog, vitals with
 * temperature units, prescriptions (frequency and route required), encryption at rest, audit of views,
 * and print logging.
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
let patientId: string;
let visitId: string;
let doctorId: string;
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
  clinicId = (await prisma.clinic.create({ data: { name: "Medical e2e", slug: `e2e-medical-${run}` } })).id;
  const branch = await prisma.clinicBranch.create({ data: { clinicId, name: "Main", isMain: true } });
  await prisma.clinicSettings.create({
    data: { clinicId, temperatureUnit: "F", letterhead: { doctorNameEn: "Dr. Test Doctor", doctorNameFa: "داکتر آزمایشی", specialtyEn: "Neurosurgeon", phones: ["+93700000000"] } },
  });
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
  doctorId = (await prisma.doctor.create({ data: { clinicId, nameLatin: "Dr. Test Doctor", userId: users.doctor } })).id;
  patientId = (
    await prisma.patient.create({
      data: { clinicId, patientCode: `P-${run}`, title: "mrs", nameLatin: "Gul Bibi", sex: "female", estimatedAgeYears: 60, ageIsEstimated: true, guardianRelation: "wife_of", guardianNameLatin: "Karim" },
    })
  ).id;
  visitId = (await prisma.patientVisit.create({ data: { clinicId, branchId: branch.id, patientId, visitNo: `OP-${run}`, consultantDoctorId: doctorId } })).id;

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

let medicineId: string;
let prescriptionId: string;

describe("access", () => {
  it("keeps medical records doctor-only by default (reception and accountant are refused)", async () => {
    for (const who of ["reception", "accountant"]) {
      expect((await http().get(`/api/v1/patients/${patientId}/medical`).set(as(who))).status).toBe(403);
      expect((await http().get(`/api/v1/visits/${visitId}`).set(as(who))).status).toBe(403);
      expect((await http().get("/api/v1/medicines").set(as(who))).status).toBe(403);
    }
    expect((await http().get(`/api/v1/patients/${patientId}/medical`).set(as("doctor"))).status).toBe(200);
  });
});

describe("medicine catalog", () => {
  it("adds medicines in capitals, refuses duplicates and finds them by form + name", async () => {
    const res = await http().post("/api/v1/medicines").set(as("doctor")).send({ dosageForm: "TAB", name: `Panadol${run}`, strength: "500mg" });
    expect(res.status).toBe(201);
    medicineId = res.body.data.id;
    expect(res.body.data.name).toBe(`PANADOL${run}`.toUpperCase());

    const dup = await http().post("/api/v1/medicines").set(as("doctor")).send({ dosageForm: "TAB", name: `panadol${run}`, strength: "500MG" });
    expect(dup.status).toBe(409);

    const found = await http().get(`/api/v1/medicines?q=${encodeURIComponent(`tab pana`)}`).set(as("doctor"));
    expect(found.body.data.map((m: { id: string }) => m.id)).toContain(medicineId);
    const wrongForm = await http().get(`/api/v1/medicines?q=${encodeURIComponent(`syp panadol${run}`)}`).set(as("doctor"));
    expect(wrongForm.body.data).toHaveLength(0);
  });
});

describe("visit", () => {
  it("stores the temperature in °C whatever unit is entered, and validates blood pressure", async () => {
    const bad = await http().put(`/api/v1/visits/${visitId}/vitals`).set(as("doctor")).send({ bpSystolic: 120 });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ path: "bpDiastolic", message: "validation.bp_pair" })]));

    const res = await http()
      .put(`/api/v1/visits/${visitId}/vitals`)
      .set(as("doctor"))
      .send({ bpSystolic: 130, bpDiastolic: 85, pulse: 78, temperature: 98.6, temperatureUnit: "F", spo2: 97, examFindings: [{ system: "Chest", finding: "Clear" }] });
    expect(res.status).toBe(200);
    expect(res.body.data.temperatureC).toBe(37);

    const again = await http().put(`/api/v1/visits/${visitId}/vitals`).set(as("doctor")).send({ temperature: 38.2, temperatureUnit: "C" });
    expect(again.body.data.temperatureC).toBe(38.2);
    expect(again.body.data.bpSystolic).toBeNull(); // replaced, not merged

    const visit = await http().get(`/api/v1/visits/${visitId}`).set(as("doctor"));
    expect(visit.body.data.temperatureUnit).toBe("F");
    expect(visit.body.data.vitals.temperatureC).toBe(38.2);
  });
});

describe("prescriptions", () => {
  it("requires frequency and route on every line", async () => {
    const res = await http()
      .post("/api/v1/prescriptions")
      .set(as("doctor"))
      .send({ visitId, items: [{ medicineId, frequency: "BID" }] });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ path: "items.0.route", message: "validation.route_required" })]));
  });

  it("writes a prescription with the diagnosis encrypted at rest", async () => {
    const res = await http()
      .post("/api/v1/prescriptions")
      .set(as("doctor"))
      .send({
        visitId,
        chiefComplaints: "Low back pain for 2 weeks",
        provisionalDiagnosis: "Lumbar disc prolapse L4-L5",
        instructions: "MRI lumbar spine",
        items: [{ medicineId, frequency: "BID", route: "ORAL", durationValue: 5, durationUnit: "days", quantity: 10 }],
      });
    expect(res.status).toBe(201);
    prescriptionId = res.body.data.id;
    expect(res.body.data.doctor.id).toBe(doctorId);
    expect(res.body.data.provisionalDiagnosis).toBe("Lumbar disc prolapse L4-L5");
    const stored = await prisma.prescription.findUnique({ where: { id: prescriptionId } });
    expect(stored?.provisionalDiagnosisEnc).not.toContain("Lumbar");
  });

  it("replaces the lines on edit and refuses a follow-up date in the past", async () => {
    const past = await http().patch(`/api/v1/prescriptions/${prescriptionId}`).set(as("doctor")).send({ followUpDate: "2020-01-01", items: [] });
    expect(past.status).toBe(400);
    const res = await http()
      .patch(`/api/v1/prescriptions/${prescriptionId}`)
      .set(as("doctor"))
      .send({ items: [{ medicineId, frequency: "TID", route: "ORAL" }, { medicineId, frequency: "HS", route: "ORAL", remarks: "after food" }] });
    expect(res.status).toBe(200);
    expect(res.body.data.items.map((i: { frequency: string }) => i.frequency)).toEqual(["TID", "HS"]);
  });

  it("returns English print data and logs every print", async () => {
    const view = await http().get(`/api/v1/prescriptions/${prescriptionId}/print`).set(as("doctor"));
    expect(view.status).toBe(200);
    expect(view.body.data.letterhead.doctorNameEn).toBe("Dr. Test Doctor");
    expect(view.body.data.patient).toMatchObject({ nameLatin: "Gul Bibi", ageYears: 60, guardianRelation: "wife_of" });
    expect(view.body.data.visit.visitNo).toBe(`OP-${run}`);
    expect(view.body.data.printCount).toBe(0);

    expect((await http().post(`/api/v1/prescriptions/${prescriptionId}/print`).set(as("doctor"))).body.data.printCount).toBe(1);
    expect((await http().post(`/api/v1/prescriptions/${prescriptionId}/print`).set(as("doctor"))).body.data.printCount).toBe(2);
    const logs = await prisma.activityLog.findMany({ where: { clinicId, action: "prescription.printed", entityId: prescriptionId } });
    expect(logs).toHaveLength(2);
  });
});

describe("medical records", () => {
  let recordId: string;

  it("saves diagnoses and treatments encrypted, shows them in the history and audits the view", async () => {
    const res = await http()
      .post("/api/v1/medical-records")
      .set(as("doctor"))
      .send({
        patientId,
        visitId,
        summary: "Radicular pain right leg",
        diagnoses: [{ description: "Sciatica", icdCode: "m54.3" }],
        treatments: [{ kind: "Physiotherapy", notes: "10 sessions" }],
      });
    expect(res.status).toBe(201);
    recordId = res.body.data.id;
    expect(res.body.data.diagnoses[0]).toMatchObject({ description: "Sciatica", icdCode: "M54.3" });

    const stored = await prisma.diagnosis.findFirst({ where: { medicalRecordId: recordId } });
    expect(stored?.descriptionEnc).not.toContain("Sciatica");

    const bad = await http().post("/api/v1/medical-records").set(as("doctor")).send({ patientId, diagnoses: [{ description: "X ray", icdCode: "nonsense" }] });
    expect(bad.status).toBe(400);

    const note = await http().post(`/api/v1/patients/${patientId}/medical-notes`).set(as("doctor")).send({ body: "Patient prefers morning visits" });
    expect(note.status).toBe(201);

    const history = await http().get(`/api/v1/patients/${patientId}/medical`).set(as("doctor"));
    expect(history.body.data.records[0].summary).toBe("Radicular pain right leg");
    expect(history.body.data.notes[0]).toMatchObject({ body: "Patient prefers morning visits", author: "doctor" });
    expect(history.body.data.visits[0].hasPrescription).toBe(true);

    const audits = await prisma.auditLog.findMany({ where: { clinicId, action: "view", entityType: "patient_medical_history", entityId: patientId } });
    expect(audits.length).toBeGreaterThan(0);
    const created = await prisma.auditLog.findFirst({ where: { clinicId, action: "create", entityType: "medical_record", entityId: recordId } });
    expect(JSON.stringify(created?.after)).not.toContain("Radicular"); // no clinical text in the plain-text log
  });

  it("edits and soft-deletes a record", async () => {
    const res = await http().patch(`/api/v1/medical-records/${recordId}`).set(as("doctor")).send({ summary: "Improved", diagnoses: [], treatments: [] });
    expect(res.status).toBe(200);
    expect(res.body.data.diagnoses).toHaveLength(0);

    expect((await http().delete(`/api/v1/medical-records/${recordId}`).set(as("doctor"))).status).toBe(200);
    const history = await http().get(`/api/v1/patients/${patientId}/medical`).set(as("doctor"));
    expect(history.body.data.records.map((r: { id: string }) => r.id)).not.toContain(recordId);
  });
});

describe("change history", () => {
  type Revision = { entityType: string; entityId: string; action: string; changedBy: string; snapshot: Record<string, unknown> };
  const history = async (entityId?: string): Promise<Revision[]> => {
    const res = await http().get(`/api/v1/patients/${patientId}/medical-revisions`).query(entityId ? { entityId } : {}).set(as("doctor"));
    expect(res.status).toBe(200);
    return res.body.data;
  };

  it("keeps the replaced prescription, vitals and record, and the removed record", async () => {
    const [rx] = await history(prescriptionId);
    expect(rx).toMatchObject({ entityType: "prescription", action: "update", changedBy: "doctor" });
    expect(rx!.snapshot).toMatchObject({ provisionalDiagnosis: "Lumbar disc prolapse L4-L5", items: [{ frequency: "BID", quantity: 10 }] });

    const all = await history();
    expect(all.find((r) => r.entityType === "visit_vitals")?.snapshot).toMatchObject({ bpSystolic: 130, temperatureC: 37 });
    const records = all.filter((r) => r.entityType === "medical_record");
    expect(records.map((r) => r.action)).toEqual(["delete", "update"]);
    expect(records[0]!.snapshot).toMatchObject({ summary: "Improved" });
    expect(records[1]!.snapshot).toMatchObject({ summary: "Radicular pain right leg", diagnoses: [{ description: "Sciatica" }] });
  });

  it("encrypts the copies, refuses to change them and hides them from other roles", async () => {
    const row = await prisma.medicalRevision.findFirstOrThrow({ where: { entityId: prescriptionId } });
    expect(row.snapshotEnc).not.toContain("Lumbar");
    await expect(prisma.medicalRevision.update({ where: { id: row.id }, data: { action: "delete" } })).rejects.toThrow();
    await expect(prisma.medicalRevision.delete({ where: { id: row.id } })).rejects.toThrow();
    expect((await http().get(`/api/v1/patients/${patientId}/medical-revisions`).set(as("reception"))).status).toBe(403);
  });

  it("keeps every version when the same record is edited at the same moment", async () => {
    const created = await http().post("/api/v1/medical-records").set(as("doctor")).send({ patientId, visitId, summary: "v0" });
    const id = created.body.data.id as string;
    const edits = await Promise.all(["v1", "v2", "v3"].map((summary) => http().patch(`/api/v1/medical-records/${id}`).set(as("doctor")).send({ summary, diagnoses: [], treatments: [] })));
    expect(edits.map((r) => r.status)).toEqual([200, 200, 200]);
    const current = (await http().get(`/api/v1/visits/${visitId}`).set(as("doctor"))).body.data.records.find((r: { id: string }) => r.id === id).summary;
    const kept = (await history(id)).map((r) => r.snapshot.summary);
    expect([current, ...kept].sort()).toEqual(["v0", "v1", "v2", "v3"]);
  });
});

describe("allergy warning", () => {
  it("refuses a matching medicine until a reason is written, and keeps a removed allergy", async () => {
    const amoxicillin = (await http().post("/api/v1/medicines").set(as("doctor")).send({ dosageForm: "CAP", name: `Amoxil${run}`, strength: "500mg", genericName: "Amoxicillin" })).body.data.id;
    const allergy = await http().post(`/api/v1/patients/${patientId}/allergies`).set(as("reception")).send({ allergen: "پنسلین", severity: "severe" });
    expect(allergy.status).toBe(201);
    const line = (id: string) => ({ medicineId: id, frequency: "TID", route: "ORAL" });
    const write = (body: object) => http().post("/api/v1/prescriptions").set(as("doctor")).send({ visitId, ...body });

    const refused = await write({ items: [line(medicineId), line(amoxicillin)] });
    expect(refused.status).toBe(400);
    expect(refused.body.error.details).toEqual([
      { path: "items.1.medicineId", message: "validation.allergy_conflict" },
      { path: "safetyOverrideReason", message: "validation.safety_reason_required" },
    ]);
    // Editing an existing prescription is checked too.
    expect((await http().patch(`/api/v1/prescriptions/${prescriptionId}`).set(as("doctor")).send({ items: [line(amoxicillin)] })).status).toBe(400);

    const safe = await write({ items: [line(medicineId)], safetyOverrideReason: "not needed" });
    expect(safe.status).toBe(201);
    expect(safe.body.data.safetyOverrideReason).toBeNull();

    const forced = await write({ items: [line(amoxicillin)], safetyOverrideReason: "Tolerated before, observed" });
    expect(forced.status).toBe(201);
    expect(forced.body.data.safetyOverrideReason).toBe("Tolerated before, observed");
    const stored = await prisma.prescription.findUniqueOrThrow({ where: { id: forced.body.data.id } });
    expect(stored.safetyOverrideReasonEnc).not.toContain("Tolerated");

    const allergyId = (await prisma.patientAllergy.findFirstOrThrow({ where: { patientId } })).id;
    expect((await http().delete(`/api/v1/patients/${patientId}/allergies/${allergyId}`).set(as("reception"))).status).toBe(200);
    const kept = await prisma.medicalRevision.findFirst({ where: { entityId: allergyId, action: "delete" } });
    expect(kept?.entityType).toBe("patient_allergy");
  });
});

describe("interaction warning", () => {
  it("checks the lines against each other and against what the patient still takes", async () => {
    const add = async (name: string, genericName: string) =>
      (await http().post("/api/v1/medicines").set(as("doctor")).send({ dosageForm: "TAB", name: `${name}${run}`, genericName })).body.data.id as string;
    const warfarin = await add("Warf", "Warfarin");
    const ibuprofen = await add("Ibu", "Ibuprofen");
    const line = (id: string, days?: number) => ({ medicineId: id, frequency: "OD", route: "ORAL", ...(days ? { durationValue: days, durationUnit: "days" } : {}) });
    const write = (body: object) => http().post("/api/v1/prescriptions").set(as("doctor")).send({ visitId, ...body });

    const together = await write({ items: [line(warfarin), line(ibuprofen)] });
    expect(together.status).toBe(400);
    expect(together.body.error.details).toEqual([
      { path: "items.0.medicineId", message: "validation.interaction_conflict" },
      { path: "items.1.medicineId", message: "validation.interaction_conflict" },
      { path: "safetyOverrideReason", message: "validation.safety_reason_required" },
    ]);

    const first = await write({ items: [line(warfarin, 10)] });
    expect(first.status).toBe(201);
    expect((await write({ items: [line(ibuprofen)] })).status).toBe(400); // still taking warfarin
    // Editing a prescription is not compared with its own old lines.
    expect((await http().patch(`/api/v1/prescriptions/${first.body.data.id}`).set(as("doctor")).send({ items: [line(ibuprofen)] })).status).toBe(200);
    expect((await http().patch(`/api/v1/prescriptions/${first.body.data.id}`).set(as("doctor")).send({ items: [line(warfarin, 10)] })).status).toBe(200);

    const visit = await http().get(`/api/v1/visits/${visitId}`).set(as("doctor"));
    expect(visit.body.data.currentMedicines).toEqual(expect.arrayContaining([expect.objectContaining({ genericName: "Warfarin" })]));

    await prisma.prescription.update({ where: { id: first.body.data.id }, data: { issuedAt: new Date(Date.now() - 11 * 86_400_000) } });
    expect((await write({ items: [line(ibuprofen)] })).status).toBe(201); // the 10 days are over
  });
});
