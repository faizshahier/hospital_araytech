import { HttpStatus, Injectable } from "@nestjs/common";
import { PatientAccess } from "../patients/patient-access.service";
import {
  DOSAGE_FORM,
  dayRange,
  fromZonedWallTime,
  findInteractions,
  matchingAllergens,
  toCelsius,
  toZonedWallTime,
  type CurrentMedicineView,
  type DosageForm,
  type MedicalHistoryView,
  type MedicalNoteView,
  type MedicalRecordView,
  type MedicalRevisionView,
  type MedicineView,
  type PrescriptionPrintView,
  type PrescriptionView,
  type TemperatureUnit,
  type VisitDetailView,
  type VisitSummaryView,
  type VitalsView,
} from "@arya-hms/shared";
import {
  medicalNoteSchema,
  medicalRecordSchema,
  medicineQuerySchema,
  medicineSchema,
  prescriptionSchema,
  updateMedicalRecordSchema,
  updateMedicineSchema,
  updatePrescriptionSchema,
  updateVisitSchema,
  visitListQuerySchema,
  vitalsSchema,
} from "@arya-hms/shared";
import { softDelete, type Prisma } from "@arya-hms/db";
import { z } from "zod";
import { AppError } from "../common/app-error";
import { CryptoService } from "../common/crypto.service";
import { ActivityService } from "../audit/activity.service";
import { AuditService } from "../audit/audit.service";
import type { AuthUser } from "../auth/auth.types";
import { mediaUrl } from "../cms/cms-document.service";
import { ageInYears } from "../patients/patients.service";
import { PrismaService, type ScopedTx } from "../prisma/prisma.service";
import { MedicalRevisionService } from "./medical-revision.service";

type Out<T extends z.ZodType> = z.output<T>;

const doctorSelect = { select: { id: true, nameLatin: true, nameLocal: true, professionalTitle: true } } as const;
const local = (json: unknown, key: string) => {
  const v = (json ?? {}) as Record<string, unknown>;
  return typeof v[key] === "string" ? (v[key] as string).trim() : "";
};
const prescriptionInclude = {
  doctor: doctorSelect,
  items: { orderBy: { sortOrder: "asc" }, include: { medicine: true } },
} satisfies Prisma.PrescriptionInclude;
const recordInclude = {
  doctor: doctorSelect,
  diagnoses: { orderBy: { createdAt: "asc" } },
  treatments: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.MedicalRecordInclude;
const visitInclude = {
  consultant: doctorSelect,
  patient: true,
  _count: { select: { prescriptions: true } },
} satisfies Prisma.PatientVisitInclude;

type PrescriptionRow = Prisma.PrescriptionGetPayload<{ include: typeof prescriptionInclude }>;
type RecordRow = Prisma.MedicalRecordGetPayload<{ include: typeof recordInclude }>;
type VisitRow = Prisma.PatientVisitGetPayload<{ include: typeof visitInclude }>;
type MedicineRow = Prisma.MedicineGetPayload<object>;
type VitalsRow = Prisma.VisitVitalsGetPayload<object>;

const num = (d: Prisma.Decimal | null): number | null => (d == null ? null : Number(d));

/** "2026-11-30" → that day as a Date (00:00 UTC), for @db.Date columns. */
const dateOnly = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** Today's date in Kabul as YYYY-MM-DD. */
export function kabulToday(now = new Date()): string {
  const t = toZonedWallTime(now);
  return `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;
}

@Injectable()
export class MedicalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly activity: ActivityService,
    private readonly audit: AuditService,
    private readonly access: PatientAccess,
    private readonly revisionLog: MedicalRevisionService,
  ) {}

  // ───────────── Presenters ─────────────

  medicine(m: MedicineRow): MedicineView {
    return { id: m.id, dosageForm: m.dosageForm, name: m.name, strength: m.strength, genericName: m.genericName, isActive: m.isActive };
  }

  private vitals(v: VitalsRow | null): VitalsView | null {
    if (!v) return null;
    return {
      bpSystolic: v.bpSystolic,
      bpDiastolic: v.bpDiastolic,
      pulse: v.pulse,
      temperatureC: num(v.temperatureC),
      spo2: v.spo2,
      weightKg: num(v.weightKg),
      examFindings: Array.isArray(v.examFindings) ? (v.examFindings as { system: string; finding: string }[]) : [],
      recordedAt: v.recordedAt.toISOString(),
    };
  }

  private prescription(p: PrescriptionRow): PrescriptionView {
    return {
      id: p.id,
      visitId: p.visitId,
      doctor: p.doctor,
      chiefComplaints: p.chiefComplaints,
      provisionalDiagnosis: this.crypto.decryptNullable(p.provisionalDiagnosisEnc),
      instructions: p.instructions,
      followUpDate: p.followUpDate ? p.followUpDate.toISOString().slice(0, 10) : null,
      safetyOverrideReason: this.crypto.decryptNullable(p.safetyOverrideReasonEnc),
      issuedAt: p.issuedAt.toISOString(),
      items: p.items.map((i) => ({
        id: i.id,
        medicine: this.medicine(i.medicine),
        frequency: i.frequency,
        route: i.route,
        durationValue: i.durationValue,
        durationUnit: i.durationUnit,
        quantity: i.quantity,
        remarks: i.remarks,
      })),
    };
  }

  private record(r: RecordRow): MedicalRecordView {
    return {
      id: r.id,
      visitId: r.visitId,
      doctor: r.doctor,
      recordedAt: r.recordedAt.toISOString(),
      summary: this.crypto.decryptNullable(r.summaryEnc),
      diagnoses: r.diagnoses.map((d) => ({ id: d.id, description: this.crypto.decrypt(d.descriptionEnc), icdCode: d.icdCode, isProvisional: d.isProvisional })),
      treatments: r.treatments.map((t) => ({ id: t.id, kind: t.kind, notes: this.crypto.decryptNullable(t.notesEnc), performedAt: t.performedAt?.toISOString() ?? null })),
    };
  }

  private visitSummary(v: VisitRow): VisitSummaryView {
    return {
      id: v.id,
      visitNo: v.visitNo,
      registeredAt: v.registeredAt.toISOString(),
      status: v.status,
      consultant: { id: v.consultant.id, nameLatin: v.consultant.nameLatin, nameLocal: (v.consultant.nameLocal ?? {}) as Record<string, string> },
      referringDoctorName: v.referringDoctorName,
      appointmentId: v.appointmentId,
      patient: {
        id: v.patient.id,
        patientCode: v.patient.patientCode,
        nameLatin: v.patient.nameLatin,
        nameLocal: v.patient.nameLocal,
        sex: v.patient.sex,
        ageYears: ageInYears(v.patient),
        ageIsEstimated: !v.patient.dateOfBirth && v.patient.ageIsEstimated,
      },
      hasPrescription: v._count.prescriptions > 0,
    };
  }

  private async temperatureUnit(): Promise<TemperatureUnit> {
    const s = await this.prisma.db.clinicSettings.findFirst({ select: { temperatureUnit: true } });
    return s?.temperatureUnit ?? "F";
  }

  private async view(actor: AuthUser, entityType: string, entityId: string) {
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "view", entityType, entityId });
  }

  /** The doctor who writes: the signed-in doctor, otherwise the visit's consultant. */
  private async writingDoctor(actor: AuthUser, consultantDoctorId?: string | null): Promise<string> {
    const own = await this.prisma.db.doctor.findFirst({ where: { userId: actor.id }, select: { id: true } });
    const id = own?.id ?? consultantDoctorId;
    if (!id) throw AppError.validation([{ path: "visitId", message: "validation.doctor_not_found" }]);
    return id;
  }

  // ───────────── Medicines catalog ─────────────

  async medicines(q: Out<typeof medicineQuerySchema>): Promise<MedicineView[]> {
    const where: Prisma.MedicineWhereInput = q.includeInactive ? {} : { isActive: true };
    const terms = (q.q ?? "").split(/\s+/).filter(Boolean);
    // "tab pana" → dosage form TAB + name starting "pana"
    const form = terms[0]?.toUpperCase();
    if (form && (DOSAGE_FORM as readonly string[]).includes(form)) {
      where.dosageForm = form as DosageForm;
      terms.shift();
    }
    const text = terms.join(" ");
    if (text) {
      where.OR = [
        { name: { contains: text, mode: "insensitive" } },
        { genericName: { contains: text, mode: "insensitive" } },
        { strength: { contains: text, mode: "insensitive" } },
      ];
    }
    const rows = await this.prisma.db.medicine.findMany({ where, orderBy: [{ name: "asc" }, { dosageForm: "asc" }, { strength: "asc" }], take: q.limit });
    return rows.map((m) => this.medicine(m));
  }

  private async assertUniqueMedicine(m: { dosageForm: DosageForm; name: string; strength: string | null }, exceptId?: string) {
    const dup = await this.prisma.db.medicine.findFirst({
      where: {
        dosageForm: m.dosageForm,
        name: { equals: m.name, mode: "insensitive" },
        strength: m.strength ? { equals: m.strength, mode: "insensitive" } : null,
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (dup) throw AppError.conflict([{ path: "name", message: "validation.medicine_exists" }]);
  }

  async createMedicine(input: Out<typeof medicineSchema>, actor: AuthUser): Promise<MedicineView> {
    const data = { ...input, name: input.name.toUpperCase(), strength: input.strength?.toUpperCase() ?? null };
    await this.assertUniqueMedicine(data);
    const row = await this.prisma.db.medicine.create({ data: { ...data, createdById: actor.id } as Prisma.MedicineUncheckedCreateInput });
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "create", entityType: "medicine", entityId: row.id, after: data });
    return this.medicine(row);
  }

  async updateMedicine(id: string, input: Out<typeof updateMedicineSchema>, actor: AuthUser): Promise<MedicineView> {
    const current = await this.prisma.db.medicine.findUnique({ where: { id } });
    if (!current) throw AppError.notFound();
    const data = {
      ...input,
      ...(input.name ? { name: input.name.toUpperCase() } : {}),
      ...(input.strength !== undefined ? { strength: input.strength?.toUpperCase() ?? null } : {}),
    };
    await this.assertUniqueMedicine(
      { dosageForm: data.dosageForm ?? current.dosageForm, name: data.name ?? current.name, strength: data.strength !== undefined ? data.strength : current.strength },
      id,
    );
    const row = await this.prisma.db.medicine.update({ where: { id }, data: { ...data, updatedById: actor.id } });
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "update", entityType: "medicine", entityId: id, after: data });
    return this.medicine(row);
  }

  // ───────────── Visits ─────────────

  async visits(q: Out<typeof visitListQuerySchema>, actor: AuthUser): Promise<VisitSummaryView[]> {
    // A doctor limited to own patients sees only their own queue.
    const own = await this.access.ownDoctorId(actor);
    const doctorId = own ?? q.doctorId;
    const day = q.date ?? kabulToday();
    const [y, m, d] = day.split("-").map(Number) as [number, number, number];
    const { start, end } = dayRange(fromZonedWallTime({ year: y, month: m, day: d, hour: 12 }));
    const rows = await this.prisma.db.patientVisit.findMany({
      where: { registeredAt: { gte: start, lt: end }, ...(q.status ? { status: q.status } : {}), ...(doctorId ? { consultantDoctorId: doctorId } : {}) },
      include: visitInclude,
      orderBy: { registeredAt: "asc" },
      take: 200,
    });
    return rows.map((v) => this.visitSummary(v));
  }

  async visit(id: string, actor: AuthUser): Promise<VisitDetailView> {
    const v = await this.prisma.db.patientVisit.findUnique({
      where: { id },
      include: {
        ...visitInclude,
        vitals: true,
        medicalRecords: { where: { deletedAt: null }, include: recordInclude, orderBy: { recordedAt: "asc" } },
        prescriptions: { include: prescriptionInclude, orderBy: { issuedAt: "asc" } },
      },
    });
    if (!v) throw AppError.notFound();
    await this.access.assertPatient(actor, v.patientId);
    const own = await this.access.ownDoctorId(actor);
    const allergies = await this.prisma.db.patientAllergy.findMany({ where: { patientId: v.patientId }, select: { allergen: true, severity: true } });
    await this.view(actor, "patient_visit", id);
    return {
      ...this.visitSummary(v),
      temperatureUnit: await this.temperatureUnit(),
      vitals: this.vitals(v.vitals),
      records: v.medicalRecords.map((r) => this.record(r)),
      prescriptions: v.prescriptions.map((p) => this.prescription(p)),
      allergies,
      currentMedicines: await this.currentMedicines(v.patientId),
      canWrite: !own || own === v.consultantDoctorId,
    };
  }

  /** 404 unless the visit belongs to one of the actor's patients; 403 when another doctor is its consultant. */
  private async writableVisit(actor: AuthUser, id: string) {
    const visit = await this.prisma.db.patientVisit.findUnique({ where: { id }, select: { id: true, patientId: true, consultantDoctorId: true } });
    if (!visit) return null;
    await this.access.assertPatient(actor, visit.patientId);
    await this.access.assertOwnDoctor(actor, visit.consultantDoctorId);
    return visit;
  }

  async updateVisit(id: string, input: Out<typeof updateVisitSchema>, actor: AuthUser) {
    if (!(await this.writableVisit(actor, id))) throw AppError.notFound();
    const res = await this.prisma.db.patientVisit.updateMany({ where: { id }, data: { referringDoctorName: input.referringDoctorName, updatedById: actor.id } });
    if (!res.count) throw AppError.notFound();
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "update", entityType: "patient_visit", entityId: id, after: { fields: ["referringDoctorName"] } });
    return { id, referringDoctorName: input.referringDoctorName };
  }

  async saveVitals(visitId: string, input: Out<typeof vitalsSchema>, actor: AuthUser): Promise<VitalsView> {
    const visit = await this.writableVisit(actor, visitId);
    if (!visit) throw AppError.notFound();
    const data = {
      bpSystolic: input.bpSystolic,
      bpDiastolic: input.bpDiastolic,
      pulse: input.pulse,
      temperatureC: input.temperature == null ? null : toCelsius(input.temperature, input.temperatureUnit),
      spo2: input.spo2,
      weightKg: input.weightKg,
      examFindings: input.examFindings,
    };
    const { existing, row } = await this.prisma.db.$transaction(async (tx: ScopedTx) => {
      await this.revisionLog.lock(tx, visitId);
      const existing = await tx.visitVitals.findUnique({ where: { visitId } });
      if (!existing) return { existing, row: await tx.visitVitals.create({ data: { ...data, clinicId: actor.clinicId, visitId, createdById: actor.id } }) };
      await this.revisionLog.keep(tx, actor, { patientId: visit.patientId, entityId: existing.id, action: "update", entityType: "visit_vitals", snapshot: this.vitals(existing)! });
      return { existing, row: await tx.visitVitals.update({ where: { visitId }, data: { ...data, updatedById: actor.id } }) };
    });
    await this.audit.record({
      clinicId: actor.clinicId,
      actorId: actor.id,
      action: existing ? "update" : "create",
      entityType: "visit_vitals",
      entityId: row.id,
      after: { fields: Object.keys(data) },
    });
    return this.vitals(row)!;
  }

  // ───────────── Patient medical history ─────────────

  async history(patientId: string, actor: AuthUser): Promise<MedicalHistoryView> {
    await this.access.assertPatient(actor, patientId);
    const [visits, records, prescriptions, notes] = await Promise.all([
      this.prisma.db.patientVisit.findMany({ where: { patientId }, include: { ...visitInclude, vitals: true }, orderBy: { registeredAt: "desc" }, take: 100 }),
      this.prisma.db.medicalRecord.findMany({ where: { patientId }, include: recordInclude, orderBy: { recordedAt: "desc" }, take: 200 }),
      this.prisma.db.prescription.findMany({ where: { patientId }, include: prescriptionInclude, orderBy: { issuedAt: "desc" }, take: 200 }),
      this.prisma.db.medicalNote.findMany({ where: { patientId }, orderBy: { createdAt: "desc" }, take: 200 }),
    ]);
    const authorIds = [...new Set(notes.map((n) => n.createdById).filter((x): x is string => !!x))];
    const authors = new Map(
      (await this.prisma.db.user.findMany({ where: { id: { in: authorIds } }, select: { id: true, fullName: true } })).map((u) => [u.id, u.fullName]),
    );
    await this.view(actor, "patient_medical_history", patientId);
    return {
      temperatureUnit: await this.temperatureUnit(),
      visits: visits.map((v) => ({ ...this.visitSummary(v), vitals: this.vitals(v.vitals) })),
      records: records.map((r) => this.record(r)),
      prescriptions: prescriptions.map((p) => this.prescription(p)),
      notes: notes.map(
        (n): MedicalNoteView => ({ id: n.id, body: this.crypto.decrypt(n.bodyEnc), createdAt: n.createdAt.toISOString(), author: n.createdById ? (authors.get(n.createdById) ?? null) : null }),
      ),
    };
  }

  /** Earlier versions of what was edited or removed in the patient's file (or of one entry). */
  async revisions(patientId: string, entityId: string | undefined, actor: AuthUser): Promise<MedicalRevisionView[]> {
    await this.access.assertPatient(actor, patientId);
    const rows = await this.revisionLog.list(patientId, entityId);
    await this.view(actor, "patient_medical_revisions", patientId);
    return rows;
  }

  async addNote(patientId: string, input: Out<typeof medicalNoteSchema>, actor: AuthUser): Promise<MedicalNoteView> {
    await this.access.assertPatient(actor, patientId);
    const row = await this.prisma.db.medicalNote.create({
      data: { patientId, bodyEnc: this.crypto.encrypt(input.body), createdById: actor.id } as Prisma.MedicalNoteUncheckedCreateInput,
    });
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "create", entityType: "medical_note", entityId: row.id, after: { patientId } });
    return { id: row.id, body: input.body, createdAt: row.createdAt.toISOString(), author: actor.fullName ?? null };
  }

  // ───────────── Medical records (diagnoses, treatments) ─────────────

  private childRows(input: Out<typeof updateMedicalRecordSchema>, clinicId: string, patientId: string, actorId: string) {
    return {
      diagnoses: input.diagnoses.map((d) => ({
        clinicId,
        patientId,
        icdCode: d.icdCode,
        descriptionEnc: this.crypto.encrypt(d.description),
        isProvisional: d.isProvisional,
        createdById: actorId,
      })),
      treatments: input.treatments.map((t) => ({
        clinicId,
        patientId,
        kind: t.kind,
        notesEnc: this.crypto.encryptNullable(t.notes),
        performedAt: t.performedAt ? new Date(t.performedAt) : null,
        createdById: actorId,
      })),
    };
  }

  async createRecord(input: Out<typeof medicalRecordSchema>, actor: AuthUser): Promise<MedicalRecordView> {
    const patient = await this.prisma.db.patient.findUnique({ where: { id: input.patientId }, select: { id: true } });
    if (!patient) throw AppError.validation([{ path: "patientId", message: "validation.patient_not_found" }]);
    await this.access.assertPatient(actor, input.patientId);
    let consultant: string | null = null;
    if (input.visitId) {
      const visit = await this.prisma.db.patientVisit.findFirst({ where: { id: input.visitId, patientId: input.patientId }, select: { consultantDoctorId: true } });
      if (!visit) throw AppError.validation([{ path: "visitId", message: "validation.visit_not_found" }]);
      consultant = visit.consultantDoctorId;
      await this.access.assertOwnDoctor(actor, consultant);
    }
    const doctorId = await this.writingDoctor(actor, consultant);
    const children = this.childRows(input, actor.clinicId, input.patientId, actor.id);
    const row = await this.prisma.db.medicalRecord.create({
      data: {
        patientId: input.patientId,
        visitId: input.visitId,
        doctorId,
        summaryEnc: this.crypto.encryptNullable(input.summary),
        createdById: actor.id,
        diagnoses: { createMany: { data: children.diagnoses } },
        treatments: { createMany: { data: children.treatments } },
      } as Prisma.MedicalRecordUncheckedCreateInput,
      include: recordInclude,
    });
    await this.audit.record({
      clinicId: actor.clinicId,
      actorId: actor.id,
      action: "create",
      entityType: "medical_record",
      entityId: row.id,
      after: { patientId: input.patientId, diagnoses: input.diagnoses.length, treatments: input.treatments.length },
    });
    return this.record(row);
  }

  async updateRecord(id: string, input: Out<typeof updateMedicalRecordSchema>, actor: AuthUser): Promise<MedicalRecordView> {
    const current = await this.prisma.db.medicalRecord.findUnique({ where: { id }, select: { id: true, patientId: true, doctorId: true } });
    if (!current) throw AppError.notFound();
    await this.access.assertPatient(actor, current.patientId);
    await this.access.assertOwnDoctor(actor, current.doctorId);
    const children = this.childRows(input, actor.clinicId, current.patientId, actor.id);
    const row = await this.prisma.db.$transaction(async (tx: ScopedTx) => {
      await this.revisionLog.lock(tx, id);
      const old = await tx.medicalRecord.findUnique({ where: { id }, include: recordInclude });
      if (!old) throw AppError.notFound(); // removed meanwhile
      await this.revisionLog.keep(tx, actor, { patientId: old.patientId, entityId: id, action: "update", entityType: "medical_record", snapshot: this.record(old) });
      await tx.diagnosis.deleteMany({ where: { medicalRecordId: id } });
      await tx.treatment.deleteMany({ where: { medicalRecordId: id } });
      await tx.diagnosis.createMany({ data: children.diagnoses.map((d) => ({ ...d, medicalRecordId: id })) });
      await tx.treatment.createMany({ data: children.treatments.map((t) => ({ ...t, medicalRecordId: id })) });
      return tx.medicalRecord.update({ where: { id }, data: { summaryEnc: this.crypto.encryptNullable(input.summary), updatedById: actor.id }, include: recordInclude });
    });
    await this.audit.record({
      clinicId: actor.clinicId,
      actorId: actor.id,
      action: "update",
      entityType: "medical_record",
      entityId: id,
      after: { fields: ["summary", "diagnoses", "treatments"], diagnoses: input.diagnoses.length, treatments: input.treatments.length },
    });
    return this.record(row);
  }

  async removeRecord(id: string, actor: AuthUser) {
    const current = await this.prisma.db.medicalRecord.findUnique({ where: { id }, select: { patientId: true, doctorId: true } });
    if (!current) throw AppError.notFound();
    await this.access.assertPatient(actor, current.patientId);
    await this.access.assertOwnDoctor(actor, current.doctorId);
    await this.prisma.db.$transaction(async (tx: ScopedTx) => {
      await this.revisionLog.lock(tx, id);
      const old = await tx.medicalRecord.findUnique({ where: { id }, include: recordInclude });
      if (!old) throw AppError.notFound();
      await this.revisionLog.keep(tx, actor, { patientId: old.patientId, entityId: id, action: "delete", entityType: "medical_record", snapshot: this.record(old) });
      await softDelete(tx as never, "MedicalRecord", { id }, actor.id);
    });
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "delete", entityType: "medical_record", entityId: id });
    return { id };
  }

  // ───────────── Prescriptions ─────────────

  /** Medicines of the patient's prescriptions whose duration has not ended (30 days when no duration was written). */
  private async currentMedicines(patientId: string, exceptPrescriptionId?: string): Promise<CurrentMedicineView[]> {
    const DAY = 86_400_000;
    const now = Date.now();
    const rows = await this.prisma.db.prescriptionItem.findMany({
      where: { prescription: { patientId, issuedAt: { gte: new Date(now - 366 * DAY) }, id: { not: exceptPrescriptionId } } },
      select: { prescriptionId: true, durationValue: true, durationUnit: true, prescription: { select: { issuedAt: true } }, medicine: { select: { dosageForm: true, name: true, genericName: true } } },
    });
    return rows
      .filter((r) => {
        const days = r.durationValue && r.durationUnit ? r.durationValue * { days: 1, weeks: 7, months: 30 }[r.durationUnit] : 30;
        return r.prescription.issuedAt.getTime() + days * DAY > now;
      })
      .map((r) => ({ prescriptionId: r.prescriptionId, ...r.medicine }));
  }

  /**
   * Every line needs an active catalog medicine. A line that matches a recorded allergy or a known serious interaction
   * (with another line or a medicine the patient still takes) is refused until the doctor
   * writes why it is prescribed anyway. Returns the reason to store: null when nothing matches.
   */
  private async checkItems(patientId: string, prescriptionId: string | undefined, { items, safetyOverrideReason }: Out<typeof updatePrescriptionSchema>): Promise<string | null> {
    const ids = [...new Set(items.map((i) => i.medicineId))];
    const found = new Map(
      (await this.prisma.db.medicine.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true, dosageForm: true, name: true, genericName: true } })).map((m) => [m.id, m]),
    );
    const missing = items.flatMap((i, n) => (found.has(i.medicineId) ? [] : [{ path: `items.${n}.medicineId`, message: "validation.medicine_required" }]));
    if (missing.length) throw AppError.validation(missing);
    const allergens = (await this.prisma.db.patientAllergy.findMany({ where: { patientId }, select: { allergen: true } })).map((a) => a.allergen);
    const current = await this.currentMedicines(patientId, prescriptionId);
    const conflicts = items.flatMap((i, n) => {
      const medicine = found.get(i.medicineId)!;
      const others = [...items.filter((_, m) => m !== n).map((x) => found.get(x.medicineId)!), ...current];
      const message = matchingAllergens(medicine, allergens).length ? "validation.allergy_conflict" : findInteractions(medicine, others).length ? "validation.interaction_conflict" : null;
      return message ? [{ path: `items.${n}.medicineId`, message }] : [];
    });
    if (!conflicts.length) return null;
    if (!safetyOverrideReason) throw AppError.validation([...conflicts, { path: "safetyOverrideReason", message: "validation.safety_reason_required" }]);
    return safetyOverrideReason;
  }

  private checkFollowUp(date: string | null) {
    if (date && date < kabulToday()) throw AppError.validation([{ path: "followUpDate", message: "validation.date_in_past" }]);
  }

  private itemRows(items: Out<typeof updatePrescriptionSchema>["items"], clinicId: string) {
    return items.map((i, n) => ({
      clinicId,
      medicineId: i.medicineId,
      frequency: i.frequency,
      route: i.route,
      durationValue: i.durationValue,
      durationUnit: i.durationUnit,
      quantity: i.quantity,
      remarks: i.remarks,
      sortOrder: n,
    }));
  }

  async createPrescription(input: Out<typeof prescriptionSchema>, actor: AuthUser): Promise<PrescriptionView> {
    const visit = await this.prisma.db.patientVisit.findUnique({ where: { id: input.visitId }, select: { id: true, patientId: true, consultantDoctorId: true } });
    if (!visit) throw AppError.validation([{ path: "visitId", message: "validation.visit_not_found" }]);
    await this.access.assertPatient(actor, visit.patientId);
    await this.access.assertOwnDoctor(actor, visit.consultantDoctorId);
    this.checkFollowUp(input.followUpDate);
    const safetyReason = await this.checkItems(visit.patientId, undefined, input);
    const doctorId = await this.writingDoctor(actor, visit.consultantDoctorId);
    const row = await this.prisma.db.prescription.create({
      data: {
        patientId: visit.patientId,
        visitId: visit.id,
        doctorId,
        chiefComplaints: input.chiefComplaints,
        provisionalDiagnosisEnc: this.crypto.encryptNullable(input.provisionalDiagnosis),
        safetyOverrideReasonEnc: this.crypto.encryptNullable(safetyReason),
        instructions: input.instructions,
        followUpDate: input.followUpDate ? dateOnly(input.followUpDate) : null,
        createdById: actor.id,
        items: { createMany: { data: this.itemRows(input.items, actor.clinicId) } },
      } as Prisma.PrescriptionUncheckedCreateInput,
      include: prescriptionInclude,
    });
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "create", entityType: "prescription", entityId: row.id, after: { visitId: visit.id, items: input.items.length, safetyOverride: safetyReason !== null } });
    return this.prescription(row);
  }

  async updatePrescription(id: string, input: Out<typeof updatePrescriptionSchema>, actor: AuthUser): Promise<PrescriptionView> {
    const current = await this.prisma.db.prescription.findUnique({ where: { id }, select: { id: true, followUpDate: true, patientId: true, doctorId: true } });
    if (!current) throw AppError.notFound();
    await this.access.assertPatient(actor, current.patientId);
    await this.access.assertOwnDoctor(actor, current.doctorId);
    // An unchanged follow-up date that has since passed may stay; a new one must not be in the past.
    const unchanged = input.followUpDate && current.followUpDate?.toISOString().slice(0, 10) === input.followUpDate;
    if (!unchanged) this.checkFollowUp(input.followUpDate);
    const safetyReason = await this.checkItems(current.patientId, id, input);
    const row = await this.prisma.db.$transaction(async (tx: ScopedTx) => {
      await this.revisionLog.lock(tx, id);
      const old = await tx.prescription.findUniqueOrThrow({ where: { id }, include: prescriptionInclude });
      await this.revisionLog.keep(tx, actor, { patientId: old.patientId, entityId: id, action: "update", entityType: "prescription", snapshot: this.prescription(old) });
      await tx.prescriptionItem.deleteMany({ where: { prescriptionId: id } });
      await tx.prescriptionItem.createMany({ data: this.itemRows(input.items, actor.clinicId).map((i) => ({ ...i, prescriptionId: id })) });
      return tx.prescription.update({
        where: { id },
        data: {
          chiefComplaints: input.chiefComplaints,
          provisionalDiagnosisEnc: this.crypto.encryptNullable(input.provisionalDiagnosis),
          safetyOverrideReasonEnc: this.crypto.encryptNullable(safetyReason),
          instructions: input.instructions,
          followUpDate: input.followUpDate ? dateOnly(input.followUpDate) : null,
          updatedById: actor.id,
        },
        include: prescriptionInclude,
      });
    });
    await this.audit.record({
      clinicId: actor.clinicId,
      actorId: actor.id,
      action: "update",
      entityType: "prescription",
      entityId: id,
      after: { fields: ["chiefComplaints", "provisionalDiagnosis", "instructions", "followUpDate", "items"], items: input.items.length, safetyOverride: safetyReason !== null },
    });
    return this.prescription(row);
  }

  private async printCount(id: string, clinicId: string) {
    return this.prisma.base.activityLog.count({ where: { clinicId, action: "prescription.printed", entityId: id } });
  }

  /** Everything the English prescription print (Part G1) needs. */
  async printView(id: string, actor: AuthUser): Promise<PrescriptionPrintView> {
    const p = await this.prisma.db.prescription.findUnique({
      where: { id },
      include: { ...prescriptionInclude, patient: true, visit: { include: { consultant: doctorSelect, vitals: true } } },
    });
    if (!p) throw AppError.notFound();
    await this.access.assertPatient(actor, p.patientId);
    if (!p.patient.nameLatin?.trim()) throw new AppError("PRINT_NAME_REQUIRED", HttpStatus.UNPROCESSABLE_ENTITY, { patientId: p.patientId });
    const [settings, clinic] = await Promise.all([
      this.prisma.db.clinicSettings.findFirst({ select: { temperatureUnit: true, letterhead: true } }),
      this.prisma.base.clinic.findUniqueOrThrow({ where: { id: actor.clinicId }, select: { name: true } }),
    ]);
    const lh = (settings?.letterhead ?? {}) as Record<string, unknown>;
    const str = (k: string) => (typeof lh[k] === "string" ? (lh[k] as string) : "");
    let logoUrl: string | null = null;
    if (typeof lh.logoMediaId === "string") {
      const media = await this.prisma.db.mediaAsset.findUnique({ where: { id: lh.logoMediaId }, select: { storageKey: true } });
      logoUrl = media ? mediaUrl(media.storageKey) : null;
    }
    await this.view(actor, "prescription", id);
    return {
      prescription: this.prescription(p),
      printCount: await this.printCount(id, actor.clinicId),
      letterhead: {
        clinicName: clinic.name,
        // The prescribing doctor's own name and title; the clinic letterhead is only the fallback.
        doctorNameEn: p.doctor.nameLatin || str("doctorNameEn"),
        doctorNameFa: local(p.doctor.nameLocal, "fa") || str("doctorNameFa"),
        specialtyEn: local(p.doctor.professionalTitle, "en") || str("specialtyEn"),
        specialtyFa: local(p.doctor.professionalTitle, "fa") || str("specialtyFa"),
        logoUrl,
        phones: Array.isArray(lh.phones) ? (lh.phones as unknown[]).filter((x): x is string => typeof x === "string") : [],
        address: str("address"),
        email: str("email"),
        social: str("social"),
      },
      patient: {
        patientCode: p.patient.patientCode,
        title: p.patient.title,
        nameLatin: p.patient.nameLatin,
        sex: p.patient.sex,
        ageYears: ageInYears(p.patient),
        guardianRelation: p.patient.guardianRelation,
        guardianNameLatin: p.patient.guardianNameLatin,
      },
      visit: p.visit
        ? { visitNo: p.visit.visitNo, registeredAt: p.visit.registeredAt.toISOString(), consultant: p.visit.consultant.nameLatin, referringDoctorName: p.visit.referringDoctorName }
        : null,
      vitals: this.vitals(p.visit?.vitals ?? null),
      temperatureUnit: settings?.temperatureUnit ?? "F",
    };
  }

  /** Called when the user prints: each print and reprint goes to the activity log (Part G3). */
  async markPrinted(id: string, actor: AuthUser): Promise<{ printCount: number }> {
    const p = await this.prisma.db.prescription.findUnique({ where: { id }, select: { id: true, patientId: true } });
    if (!p) throw AppError.notFound();
    await this.access.assertPatient(actor, p.patientId);
    const before = await this.printCount(id, actor.clinicId);
    await this.activity.log({
      clinicId: actor.clinicId,
      actorId: actor.id,
      action: "prescription.printed",
      entityType: "prescription",
      entityId: id,
      metadata: { reprint: before > 0 },
    });
    return { printCount: before + 1 };
  }
}
