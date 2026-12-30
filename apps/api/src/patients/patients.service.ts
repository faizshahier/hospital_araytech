import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import {
  PERMISSIONS,
  normalizePhone,
  toLatinDigits,
  toZonedWallTime,
  type CreatePatientData,
  type PatientDocumentView,
  type PatientListQuery,
  type PatientProfile,
  type PatientSummary,
} from "@arya-hms/shared";
import { nextDocumentNumber, softDelete, type Prisma } from "@arya-hms/db";
import { z } from "zod";
import { patientAllergySchema, patientContactSchema, updatePatientSchema } from "@arya-hms/shared";
import { AppError } from "../common/app-error";
import { CryptoService } from "../common/crypto.service";
import { Page, skipTake } from "../common/page";
import { ActivityService } from "../audit/activity.service";
import { MedicalRevisionService } from "../medical/medical-revision.service";
import type { AuthUser } from "../auth/auth.types";
import { PrismaService, type ScopedTx } from "../prisma/prisma.service";
import { StorageService } from "../storage/storage.service";

export const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;

type PatientRow = Prisma.PatientGetPayload<object>;

/** Age in whole years today (Kabul), from date of birth or the estimated age. */
export function ageInYears(p: { dateOfBirth: Date | null; estimatedAgeYears: number | null }, now = new Date()): number | null {
  if (p.dateOfBirth) {
    const t = toZonedWallTime(now);
    const b = p.dateOfBirth;
    let age = t.year - b.getUTCFullYear();
    if (t.month < b.getUTCMonth() + 1 || (t.month === b.getUTCMonth() + 1 && t.day < b.getUTCDate())) age -= 1;
    return Math.max(0, age);
  }
  return p.estimatedAgeYears;
}

/** File type from its first bytes: PDF or image. */
export function sniffDocumentType(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 8) return null;
  if (buf.subarray(0, 5).toString("ascii") === "%PDF-") return { mime: "application/pdf", ext: "pdf" };
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" };
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}

@Injectable()
export class PatientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly storage: StorageService,
    private readonly activity: ActivityService,
    private readonly revisions: MedicalRevisionService,
  ) {}

  summary(p: PatientRow): PatientSummary {
    return {
      id: p.id,
      patientCode: p.patientCode,
      title: p.title,
      nameLatin: p.nameLatin,
      nameLocal: p.nameLocal,
      fatherName: p.fatherName,
      specialtyId: p.specialtyId,
      doctorId: p.doctorId,
      sex: p.sex,
      ageYears: ageInYears(p),
      ageIsEstimated: !p.dateOfBirth && p.ageIsEstimated,
      phone: p.phone,
      createdAt: p.createdAt.toISOString(),
    };
  }

  /** `scope` limits a doctor to their own patients (see PatientAccess). */
  async list(q: PatientListQuery, scope: Prisma.PatientWhereInput | null = null): Promise<Page<PatientSummary>> {
    const where: Prisma.PatientWhereInput = {};
    const and: Prisma.PatientWhereInput[] = [];
    if (scope) and.push(scope);
    if (q.q) {
      const text = toLatinDigits(q.q.trim());
      const phone = normalizePhone(text);
      const digits = text.replace(/\D/g, "");
      const or: Prisma.PatientWhereInput[] = [
        { patientCode: { contains: text, mode: "insensitive" } },
        { nameLatin: { contains: text, mode: "insensitive" } },
        { nameLocal: { contains: q.q.trim(), mode: "insensitive" } },
      ];
      if (phone) or.push({ phone });
      else if (digits.length >= 4) or.push({ phone: { contains: digits.replace(/^0/, "") } });
      and.push({ OR: or });
    }
    if (q.sex) and.push({ sex: q.sex });
    if (q.createdFrom) and.push({ createdAt: { gte: new Date(`${q.createdFrom}T00:00:00+04:30`) } });
    if (q.createdTo) and.push({ createdAt: { lt: new Date(new Date(`${q.createdTo}T00:00:00+04:30`).getTime() + 86_400_000) } });
    if (and.length) where.AND = and;

    const orderBy: Prisma.PatientOrderByWithRelationInput =
      q.sort === "name" ? { nameLatin: { sort: "asc", nulls: "last" } } : q.sort === "code" ? { patientCode: "asc" } : { createdAt: "desc" };
    const [rows, total] = await Promise.all([
      this.prisma.db.patient.findMany({ where, orderBy, ...skipTake(q) }),
      this.prisma.db.patient.count({ where }),
    ]);
    return Page.of(rows.map((r) => this.summary(r)), total, q);
  }

  private async load(id: string): Promise<PatientRow> {
    const row = await this.prisma.db.patient.findUnique({ where: { id } });
    if (!row) throw AppError.notFound();
    return row;
  }

  async get(id: string, user: AuthUser): Promise<PatientProfile> {
    const p = await this.prisma.db.patient.findUnique({
      where: { id },
      include: {
        contacts: { orderBy: { createdAt: "asc" } },
        allergies: { orderBy: { createdAt: "asc" } },
        specialty: { select: { id: true, name: true } },
        doctor: { select: { id: true, nameLatin: true, nameLocal: true } },
        _count: { select: { visits: true, appointments: { where: { deletedAt: null } }, documents: true } },
      },
    });
    if (!p) throw AppError.notFound();
    let balance: PatientProfile["balance"] = null;
    if (user.permissions.has(PERMISSIONS.PAYMENTS_READ)) {
      const rows = await this.prisma.base.$queryRaw<{ total_invoiced: string; total_paid: string; balance: string }[]>`
        SELECT total_invoiced::text, total_paid::text, balance::text FROM v_patient_balances
        WHERE patient_id = ${id}::uuid AND clinic_id = ${user.clinicId}::uuid`;
      const r = rows[0];
      balance = r ? { totalInvoiced: r.total_invoiced, totalPaid: r.total_paid, balance: r.balance } : null;
    }
    return {
      ...this.summary(p),
      specialty: p.specialty ? { id: p.specialty.id, name: p.specialty.name as Record<string, string> } : null,
      doctor: p.doctor ? { id: p.doctor.id, nameLatin: p.doctor.nameLatin, nameLocal: p.doctor.nameLocal as Record<string, string> } : null,
      guardianRelation: p.guardianRelation,
      guardianNameLatin: p.guardianNameLatin,
      dateOfBirth: p.dateOfBirth ? p.dateOfBirth.toISOString().slice(0, 10) : null,
      estimatedAgeYears: p.estimatedAgeYears,
      nationalId: this.crypto.decryptNullable(p.nationalIdEnc),
      preferredLocale: p.preferredLocale,
      address: p.address,
      bloodGroup: p.bloodGroup,
      updatedAt: p.updatedAt.toISOString(),
      contacts: p.contacts.map((c) => ({ id: c.id, name: c.name, relation: c.relation, phone: c.phone, isEmergency: c.isEmergency })),
      allergies: p.allergies.map((a) => ({ id: a.id, allergen: a.allergen, reaction: a.reaction, severity: a.severity })),
      counts: { visits: p._count.visits, appointments: p._count.appointments, documents: p._count.documents },
      balance,
    };
  }

  private columns(input: Partial<CreatePatientData>) {
    const data: Prisma.PatientUncheckedUpdateInput = {};
    const copy = [
      "title",
      "nameLatin",
      "nameLocal",
      "fatherName",
      "specialtyId",
      "doctorId",
      "guardianRelation",
      "guardianNameLatin",
      "sex",
      "phone",
      "preferredLocale",
      "address",
      "bloodGroup",
    ] as const;
    for (const k of copy) if (input[k] !== undefined) (data as Record<string, unknown>)[k] = input[k];
    if (input.dateOfBirth !== undefined || input.estimatedAgeYears !== undefined) {
      data.dateOfBirth = input.dateOfBirth ? new Date(`${input.dateOfBirth}T00:00:00Z`) : null;
      data.estimatedAgeYears = input.dateOfBirth ? null : (input.estimatedAgeYears ?? null);
      data.ageIsEstimated = !input.dateOfBirth && input.estimatedAgeYears !== null && input.estimatedAgeYears !== undefined;
    }
    if (input.nationalId !== undefined) Object.assign(data, this.crypto.nationalIdColumns(input.nationalId));
    return data;
  }

  /** The chosen department and doctor must exist in this clinic. */
  private async checkLinks(input: { specialtyId?: string | null; doctorId?: string | null }, client: ScopedTx | PrismaService["db"] = this.prisma.db) {
    const errors: { path: string; message: string }[] = [];
    if (input.specialtyId && !(await client.specialty.findUnique({ where: { id: input.specialtyId }, select: { id: true } }))) {
      errors.push({ path: "specialtyId", message: "validation.specialty_not_found" });
    }
    if (input.doctorId && !(await client.doctor.findUnique({ where: { id: input.doctorId }, select: { id: true } }))) {
      errors.push({ path: "doctorId", message: "validation.doctor_not_found" });
    }
    if (errors.length) throw AppError.validation(errors);
  }

  /** Register a patient with the next patient code (P00042…). */
  async create(input: CreatePatientData, actor: AuthUser, tx?: ScopedTx): Promise<PatientSummary> {
    await this.checkLinks(input, tx ?? this.prisma.db);
    const settings = await this.prisma.db.clinicSettings.findFirst({ select: { patientCodePrefix: true } });
    const client = tx ?? this.prisma.db;
    const patientCode = await nextDocumentNumber(client, actor.clinicId, "patient_code", { prefix: settings?.patientCodePrefix });
    const row = await client.patient.create({
      data: { ...(this.columns(input) as Prisma.PatientUncheckedCreateInput), clinicId: actor.clinicId, patientCode, createdById: actor.id },
    });
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "patient.created", entityType: "patient", entityId: row.id });
    return this.summary(row);
  }

  async update(id: string, raw: z.output<typeof updatePatientSchema>, actor: AuthUser, user: AuthUser) {
    const current = await this.load(id);
    const merged = {
      dateOfBirth: raw.dateOfBirth !== undefined ? raw.dateOfBirth : current.dateOfBirth?.toISOString().slice(0, 10) ?? null,
      estimatedAgeYears: raw.estimatedAgeYears !== undefined ? raw.estimatedAgeYears : current.estimatedAgeYears,
    };
    const nameLatin = raw.nameLatin !== undefined ? raw.nameLatin : current.nameLatin;
    const nameLocal = raw.nameLocal !== undefined ? raw.nameLocal : current.nameLocal;
    if (!nameLatin && !nameLocal) throw AppError.validation([{ path: "nameLocal", message: "validation.name_required" }]);
    await this.checkLinks(raw);
    const data = this.columns({ ...raw, ...(raw.dateOfBirth !== undefined || raw.estimatedAgeYears !== undefined ? merged : {}) } as Partial<CreatePatientData>);
    await this.prisma.db.patient.update({ where: { id }, data: { ...data, updatedById: actor.id } });
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "patient.updated", entityType: "patient", entityId: id });
    return this.get(id, user);
  }

  async remove(id: string, actor: AuthUser) {
    const count = await softDelete(this.prisma.db as never, "Patient", { id }, actor.id);
    if (!count) throw AppError.notFound();
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "patient.deleted", entityType: "patient", entityId: id });
  }

  // ───────────── Contacts and allergies ─────────────

  async addContact(patientId: string, input: z.output<typeof patientContactSchema>, actor: AuthUser) {
    await this.load(patientId);
    return this.prisma.db.patientContact.create({
      data: { patientId, ...input, createdById: actor.id } as Prisma.PatientContactUncheckedCreateInput,
    });
  }

  async removeContact(patientId: string, contactId: string) {
    const res = await this.prisma.db.patientContact.deleteMany({ where: { id: contactId, patientId } });
    if (!res.count) throw AppError.notFound();
  }

  async addAllergy(patientId: string, input: z.output<typeof patientAllergySchema>, actor: AuthUser) {
    await this.load(patientId);
    return this.prisma.db.patientAllergy.create({
      data: { patientId, ...input, createdById: actor.id } as Prisma.PatientAllergyUncheckedCreateInput,
    });
  }

  async removeAllergy(patientId: string, allergyId: string, actor: AuthUser) {
    await this.prisma.db.$transaction(async (tx: ScopedTx) => {
      await this.revisions.lock(tx, allergyId);
      const old = await tx.patientAllergy.findFirst({ where: { id: allergyId, patientId }, select: { allergen: true, reaction: true, severity: true } });
      if (!old) throw AppError.notFound();
      await this.revisions.keep(tx, actor, { patientId, entityId: allergyId, action: "delete", entityType: "patient_allergy", snapshot: old });
      await tx.patientAllergy.deleteMany({ where: { id: allergyId, patientId } });
    });
  }

  // ───────────── Visits ─────────────

  async visits(patientId: string) {
    await this.load(patientId);
    const rows = await this.prisma.db.patientVisit.findMany({
      where: { patientId },
      orderBy: { registeredAt: "desc" },
      include: { consultant: { select: { nameLatin: true } } },
      take: 100,
    });
    return rows.map((v) => ({
      id: v.id,
      visitNo: v.visitNo,
      registeredAt: v.registeredAt.toISOString(),
      status: v.status,
      consultant: v.consultant.nameLatin,
      referringDoctorName: v.referringDoctorName,
      appointmentId: v.appointmentId,
    }));
  }

  // ───────────── Documents (private storage, signed links) ─────────────

  async documents(patientId: string): Promise<PatientDocumentView[]> {
    await this.load(patientId);
    const rows = await this.prisma.db.patientDocument.findMany({
      where: { patientId, media: { deletedAt: null } },
      orderBy: { createdAt: "desc" },
      include: { media: { select: { mimeType: true, sizeBytes: true } } },
    });
    return rows.map((d) => ({
      id: d.id,
      kind: d.kind,
      title: d.title,
      mimeType: d.media.mimeType,
      sizeBytes: d.media.sizeBytes,
      createdAt: d.createdAt.toISOString(),
    }));
  }

  async uploadDocument(
    patientId: string,
    file: { buffer: Buffer; size: number } | undefined,
    meta: { kind: string; title: string | null },
    actor: AuthUser,
  ): Promise<PatientDocumentView> {
    await this.load(patientId);
    if (!file?.buffer?.length) throw AppError.validation([{ path: "file", message: "validation.required" }]);
    if (file.size > MAX_DOCUMENT_BYTES) throw AppError.validation([{ path: "file", message: "validation.document_too_large" }]);
    const type = sniffDocumentType(file.buffer);
    if (!type) throw AppError.validation([{ path: "file", message: "validation.document_type" }]);

    const mediaId = randomUUID();
    const key = `private/${actor.clinicId}/patients/${patientId}/${mediaId}.${type.ext}`;
    await this.storage.put(key, file.buffer, type.mime);
    const doc = await this.prisma.base.$transaction(async (tx) => {
      await tx.mediaAsset.create({
        data: { id: mediaId, clinicId: actor.clinicId, storageKey: key, mimeType: type.mime, sizeBytes: file.size, isPrivate: true, createdById: actor.id },
      });
      return tx.patientDocument.create({
        data: { clinicId: actor.clinicId, patientId, mediaId, kind: meta.kind, title: meta.title, createdById: actor.id },
      });
    });
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "patient_document.uploaded", entityType: "patient_document", entityId: doc.id });
    return { id: doc.id, kind: doc.kind, title: doc.title, mimeType: type.mime, sizeBytes: file.size, createdAt: doc.createdAt.toISOString() };
  }

  /** A link valid for 5 minutes; every view is written to the activity log. */
  async documentUrl(patientId: string, documentId: string, actor: AuthUser): Promise<{ url: string; expiresInSeconds: number }> {
    const doc = await this.prisma.db.patientDocument.findFirst({
      where: { id: documentId, patientId, media: { deletedAt: null } },
      include: { media: { select: { storageKey: true } }, patient: { select: { patientCode: true } } },
    });
    if (!doc) throw AppError.notFound();
    const ext = doc.media.storageKey.split(".").pop() ?? "bin";
    const url = await this.storage.signedDownloadUrl(doc.media.storageKey, `${doc.patient.patientCode}-${doc.kind}.${ext}`);
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "patient_document.viewed", entityType: "patient_document", entityId: documentId });
    return { url, expiresInSeconds: 300 };
  }

  async removeDocument(patientId: string, documentId: string, actor: AuthUser) {
    const doc = await this.prisma.db.patientDocument.findFirst({ where: { id: documentId, patientId }, select: { mediaId: true } });
    if (!doc) throw AppError.notFound();
    await this.prisma.db.mediaAsset.updateMany({ where: { id: doc.mediaId }, data: { deletedAt: new Date(), updatedById: actor.id } });
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "patient_document.deleted", entityType: "patient_document", entityId: documentId });
  }
}
