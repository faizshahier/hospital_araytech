import { z } from "zod";
import { GUARDIAN_RELATION, PERSON_TITLE, SEX } from "../enums";
import { localeSchema, paginationQuerySchema, phoneSchema } from "./common";
import { isoDateSchema } from "./public";

/** Names printed on prescriptions and bills must be in Latin letters (Part G). */
const latinName = z
  .string()
  .trim()
  .min(2, "validation.name_too_short")
  .max(120, "validation.name_too_long")
  .regex(/^[A-Za-z][A-Za-z .'-]*$/, "validation.latin_only");

const blankToNull = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" || v === undefined ? null : v), schema.nullable());

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;

const uuidOrNull = blankToNull(z.string().uuid("validation.invalid"));

const patientFields = {
  title: blankToNull(z.enum(PERSON_TITLE)),
  /** Optional: needed only when printing (the print asks for it). */
  nameLatin: blankToNull(latinName),
  nameLocal: blankToNull(z.string().trim().max(120, "validation.name_too_long")),
  fatherName: blankToNull(z.string().trim().max(120, "validation.name_too_long")),
  /** Department: one of the doctor specialties. */
  specialtyId: uuidOrNull,
  /** The patient's doctor. */
  doctorId: uuidOrNull,
  guardianRelation: blankToNull(z.enum(GUARDIAN_RELATION)),
  guardianNameLatin: blankToNull(latinName),
  sex: z.enum(SEX),
  dateOfBirth: blankToNull(isoDateSchema),
  estimatedAgeYears: blankToNull(z.coerce.number().int().min(0, "validation.age_invalid").max(130, "validation.age_invalid")),
  phone: blankToNull(phoneSchema),
  nationalId: blankToNull(z.string().trim().max(40)),
  preferredLocale: localeSchema.default("fa"),
  address: blankToNull(z.string().trim().max(300)),
  bloodGroup: blankToNull(z.enum(BLOOD_GROUPS)),
};

/** Register a patient: a name (Dari/Pashto or Latin letters) and sex are required; everything else is optional. */
export const createPatientSchema = z
  .object(patientFields)
  .refine((p) => !!p.nameLatin || !!p.nameLocal, { message: "validation.name_required", path: ["nameLocal"] })
  .refine((p) => !p.dateOfBirth || p.dateOfBirth <= new Date().toISOString().slice(0, 10), {
    message: "validation.date_in_future",
    path: ["dateOfBirth"],
  });
export type CreatePatientInput = z.input<typeof createPatientSchema>;
export type CreatePatientData = z.output<typeof createPatientSchema>;

export const updatePatientSchema = z.object(patientFields).partial();
export type UpdatePatientInput = z.input<typeof updatePatientSchema>;

export const patientListQuerySchema = paginationQuerySchema.extend({
  sex: z.enum(SEX).optional(),
  createdFrom: isoDateSchema.optional(),
  createdTo: isoDateSchema.optional(),
});
export type PatientListQuery = z.infer<typeof patientListQuerySchema>;

export const patientContactSchema = z.object({
  name: z.string().trim().min(2, "validation.name_too_short").max(120),
  relation: blankToNull(z.string().trim().max(60)),
  phone: phoneSchema,
  isEmergency: z.boolean().default(false),
});
export type PatientContactInput = z.input<typeof patientContactSchema>;

export const ALLERGY_SEVERITY = ["mild", "moderate", "severe"] as const;
export const patientAllergySchema = z.object({
  allergen: z.string().trim().min(2, "validation.required").max(120),
  reaction: blankToNull(z.string().trim().max(300)),
  severity: blankToNull(z.enum(ALLERGY_SEVERITY)),
});
export type PatientAllergyInput = z.input<typeof patientAllergySchema>;

export const DOCUMENT_KINDS = ["imaging", "lab_report", "referral", "prescription", "id_card", "other"] as const;

// ───────────── Shapes returned by the API ─────────────

export interface PatientSummary {
  id: string;
  patientCode: string;
  title: string | null;
  nameLatin: string | null;
  nameLocal: string | null;
  fatherName: string | null;
  /** Department (specialty) and the patient's doctor, chosen at registration. */
  specialtyId: string | null;
  doctorId: string | null;
  sex: string;
  ageYears: number | null;
  ageIsEstimated: boolean;
  phone: string | null;
  createdAt: string;
}

export interface PatientProfile extends PatientSummary {
  specialty: { id: string; name: Record<string, string> } | null;
  doctor: { id: string; nameLatin: string; nameLocal: Record<string, string> } | null;
  guardianRelation: string | null;
  guardianNameLatin: string | null;
  dateOfBirth: string | null;
  estimatedAgeYears: number | null;
  nationalId: string | null;
  preferredLocale: string;
  address: string | null;
  bloodGroup: string | null;
  updatedAt: string;
  contacts: { id: string; name: string; relation: string | null; phone: string; isEmergency: boolean }[];
  allergies: { id: string; allergen: string; reaction: string | null; severity: string | null }[];
  counts: { visits: number; appointments: number; documents: number };
  /** Only for users who may see payments. */
  balance: { totalInvoiced: string; totalPaid: string; balance: string } | null;
}

export interface PatientDocumentView {
  id: string;
  kind: string;
  title: string | null;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}
