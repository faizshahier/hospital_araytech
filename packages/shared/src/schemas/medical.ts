import { z } from "zod";
import { DOSAGE_FORM, DURATION_UNIT, FREQUENCY, ROUTE, TEMPERATURE_UNIT, type TemperatureUnit, type DosageForm, type DurationUnit, type Frequency, type Route } from "../enums";
import { isoDateSchema } from "./public";

const blankToNull = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" || v === undefined ? null : v), schema.nullable());

const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v ?? null), z.string().trim().max(max, "validation.too_long").nullable());

const intRange = (min: number, max: number) =>
  blankToNull(z.coerce.number().int("validation.number_invalid").min(min, "validation.out_of_range").max(max, "validation.out_of_range"));

const numRange = (min: number, max: number) =>
  blankToNull(z.coerce.number("validation.number_invalid").min(min, "validation.out_of_range").max(max, "validation.out_of_range"));

// ───────────── Temperature (stored in °C, shown in the clinic's unit) ─────────────

export const toCelsius = (value: number, unit: TemperatureUnit): number =>
  Math.round((unit === "F" ? ((value - 32) * 5) / 9 : value) * 10) / 10;

export const fromCelsius = (celsius: number, unit: TemperatureUnit): number =>
  Math.round((unit === "F" ? (celsius * 9) / 5 + 32 : celsius) * 10) / 10;

// ───────────── Vitals ─────────────

export const examFindingSchema = z.object({
  system: z.string().trim().min(1, "validation.required").max(40, "validation.too_long"),
  finding: z.string().trim().min(1, "validation.required").max(300, "validation.too_long"),
});

export const vitalsSchema = z
  .object({
    bpSystolic: intRange(40, 300),
    bpDiastolic: intRange(20, 200),
    pulse: intRange(20, 250),
    temperature: numRange(25, 113),
    temperatureUnit: z.enum(TEMPERATURE_UNIT).default("C"),
    spo2: intRange(40, 100),
    weightKg: numRange(0.5, 400),
    examFindings: z.array(examFindingSchema).max(12).default([]),
  })
  .superRefine((v, ctx) => {
    if ((v.bpSystolic == null) !== (v.bpDiastolic == null)) {
      ctx.addIssue({ code: "custom", path: [v.bpSystolic == null ? "bpSystolic" : "bpDiastolic"], message: "validation.bp_pair" });
    } else if (v.bpSystolic != null && v.bpDiastolic != null && v.bpDiastolic >= v.bpSystolic) {
      ctx.addIssue({ code: "custom", path: ["bpDiastolic"], message: "validation.bp_order" });
    }
    if (v.temperature != null) {
      const c = toCelsius(v.temperature, v.temperatureUnit);
      if (c < 25 || c > 45) ctx.addIssue({ code: "custom", path: ["temperature"], message: "validation.out_of_range" });
    }
  });
export type VitalsInput = z.input<typeof vitalsSchema>;

// ───────────── Medicines catalog ─────────────

export const medicineSchema = z.object({
  dosageForm: z.enum(DOSAGE_FORM),
  name: z
    .string()
    .trim()
    .min(2, "validation.name_too_short")
    .max(120, "validation.name_too_long")
    .regex(/^[A-Za-z0-9][A-Za-z0-9 .,+\-/()%]*$/, "validation.latin_only"),
  strength: optionalText(40),
  genericName: optionalText(120),
});
export const updateMedicineSchema = medicineSchema.partial().extend({ isActive: z.boolean().optional() });
export type MedicineInput = z.input<typeof medicineSchema>;

export const medicineQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  includeInactive: z.preprocess((v) => v === "true" || v === true, z.boolean()).default(false),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// ───────────── Prescriptions ─────────────

export const prescriptionItemSchema = z
  .object({
    medicineId: z.uuid("validation.medicine_required"),
    // Frequency and route are required on every line (Part G: the paper sample has lines without them).
    frequency: z.enum(FREQUENCY, "validation.frequency_required"),
    route: z.enum(ROUTE, "validation.route_required"),
    durationValue: intRange(1, 365),
    durationUnit: blankToNull(z.enum(DURATION_UNIT)),
    quantity: intRange(1, 10000),
    remarks: optionalText(200),
  })
  .superRefine((v, ctx) => {
    if (v.durationValue != null && v.durationUnit == null) ctx.addIssue({ code: "custom", path: ["durationUnit"], message: "validation.duration_unit_required" });
    if (v.durationValue == null && v.durationUnit != null) ctx.addIssue({ code: "custom", path: ["durationValue"], message: "validation.required" });
  });
export type PrescriptionItemInput = z.input<typeof prescriptionItemSchema>;

export const prescriptionSchema = z.object({
  visitId: z.uuid(),
  chiefComplaints: optionalText(2000),
  provisionalDiagnosis: optionalText(2000),
  instructions: optionalText(3000),
  followUpDate: blankToNull(isoDateSchema),
  /** Required when a line matches a recorded allergy or a known serious interaction. */
  safetyOverrideReason: optionalText(500),
  items: z.array(prescriptionItemSchema).max(30),
});
export const updatePrescriptionSchema = prescriptionSchema.omit({ visitId: true });
export type PrescriptionInput = z.input<typeof prescriptionSchema>;

// ───────────── Medical records (diagnoses, treatments, notes) ─────────────

export const diagnosisSchema = z.object({
  description: z.string().trim().min(2, "validation.required").max(1000, "validation.too_long"),
  icdCode: blankToNull(
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z][0-9]{2}(\.[0-9A-Z]{1,4})?$/, "validation.icd_invalid"),
  ),
  isProvisional: z.boolean().default(true),
});

export const treatmentSchema = z.object({
  kind: z.string().trim().min(2, "validation.required").max(120, "validation.too_long"),
  notes: optionalText(2000),
  performedAt: blankToNull(z.iso.datetime({ offset: true, message: "validation.datetime_invalid" })),
});

export const medicalRecordSchema = z.object({
  patientId: z.uuid(),
  visitId: blankToNull(z.uuid()),
  summary: optionalText(5000),
  diagnoses: z.array(diagnosisSchema).max(20).default([]),
  treatments: z.array(treatmentSchema).max(20).default([]),
});
export const updateMedicalRecordSchema = medicalRecordSchema.omit({ patientId: true, visitId: true });
export type MedicalRecordInput = z.input<typeof medicalRecordSchema>;

export const medicalNoteSchema = z.object({ body: z.string().trim().min(1, "validation.required").max(5000, "validation.too_long") });

export const medicalRevisionQuerySchema = z.object({ entityId: z.uuid().optional() });

export const updateVisitSchema = z.object({ referringDoctorName: optionalText(120) });

export const visitListQuerySchema = z.object({
  date: isoDateSchema.optional(),
  status: z.enum(["open", "closed", "cancelled"]).optional(),
  doctorId: z.uuid().optional(),
});

// ───────────── Shapes returned by the API ─────────────

export interface MedicineView {
  id: string;
  dosageForm: DosageForm;
  name: string;
  strength: string | null;
  genericName: string | null;
  isActive: boolean;
}

/** "TAB PANADOL 500MG" — how a medicine is written on the prescription. */
export const medicineLabel = (m: Pick<MedicineView, "dosageForm" | "name" | "strength">): string =>
  [m.dosageForm, m.name, m.strength].filter(Boolean).join(" ").toUpperCase();

export interface VitalsView {
  bpSystolic: number | null;
  bpDiastolic: number | null;
  pulse: number | null;
  temperatureC: number | null;
  spo2: number | null;
  weightKg: number | null;
  examFindings: { system: string; finding: string }[];
  recordedAt: string;
}

export interface PrescriptionItemView {
  id: string;
  medicine: MedicineView;
  frequency: Frequency;
  route: Route;
  durationValue: number | null;
  durationUnit: DurationUnit | null;
  quantity: number | null;
  remarks: string | null;
}

export interface PrescriptionView {
  id: string;
  visitId: string | null;
  doctor: { id: string; nameLatin: string };
  chiefComplaints: string | null;
  provisionalDiagnosis: string | null;
  instructions: string | null;
  followUpDate: string | null;
  /** Why it was prescribed despite an allergy or interaction warning. */
  safetyOverrideReason: string | null;
  issuedAt: string;
  items: PrescriptionItemView[];
}

export interface MedicalRecordView {
  id: string;
  visitId: string | null;
  doctor: { id: string; nameLatin: string };
  recordedAt: string;
  summary: string | null;
  diagnoses: { id: string; description: string; icdCode: string | null; isProvisional: boolean }[];
  treatments: { id: string; kind: string; notes: string | null; performedAt: string | null }[];
}

export interface MedicalNoteView {
  id: string;
  body: string;
  createdAt: string;
  author: string | null;
}

/** The replaced version of a clinical entry, exactly as it was shown before the change. */
export type MedicalRevisionSnapshot =
  | { entityType: "medical_record"; snapshot: MedicalRecordView }
  | { entityType: "prescription"; snapshot: PrescriptionView }
  | { entityType: "visit_vitals"; snapshot: VitalsView }
  | { entityType: "patient_allergy"; snapshot: { allergen: string; reaction: string | null; severity: string | null } };
export type MedicalRevisionEntity = MedicalRevisionSnapshot["entityType"];
export type MedicalRevisionView = {
  id: string;
  entityId: string;
  action: "update" | "delete";
  changedAt: string;
  changedBy: string | null;
} & MedicalRevisionSnapshot;

export interface VisitSummaryView {
  id: string;
  visitNo: string;
  registeredAt: string;
  status: "open" | "closed" | "cancelled";
  consultant: { id: string; nameLatin: string; nameLocal?: Record<string, string> };
  referringDoctorName: string | null;
  appointmentId: string | null;
  patient: { id: string; patientCode: string; nameLatin: string | null; nameLocal: string | null; sex: string; ageYears: number | null; ageIsEstimated: boolean };
  hasPrescription: boolean;
}

export interface CurrentMedicineView {
  prescriptionId: string;
  dosageForm: DosageForm;
  name: string;
  genericName: string | null;
}

export interface VisitDetailView extends VisitSummaryView {
  temperatureUnit: TemperatureUnit;
  vitals: VitalsView | null;
  records: MedicalRecordView[];
  prescriptions: PrescriptionView[];
  allergies: { allergen: string; severity: string | null }[];
  /** What the patient should still be taking from earlier prescriptions, for the interaction check. */
  currentMedicines: CurrentMedicineView[];
  /** False for a doctor limited to own patients when another doctor is the consultant: the visit is read-only. */
  canWrite: boolean;
}

export interface MedicalHistoryView {
  temperatureUnit: TemperatureUnit;
  visits: (VisitSummaryView & { vitals: VitalsView | null })[];
  records: MedicalRecordView[];
  prescriptions: PrescriptionView[];
  notes: MedicalNoteView[];
}

/** Everything the printed prescription (Part G1) needs, in English. */
export interface PrescriptionPrintView {
  prescription: PrescriptionView;
  printCount: number;
  letterhead: {
    clinicName: string;
    doctorNameEn: string;
    doctorNameFa: string;
    specialtyEn: string;
    specialtyFa: string;
    logoUrl: string | null;
    phones: string[];
    address: string;
    email: string;
    social: string;
  };
  patient: {
    patientCode: string;
    title: string | null;
    nameLatin: string;
    sex: string;
    ageYears: number | null;
    guardianRelation: string | null;
    guardianNameLatin: string | null;
  };
  visit: { visitNo: string; registeredAt: string; consultant: string; referringDoctorName: string | null } | null;
  vitals: VitalsView | null;
  temperatureUnit: TemperatureUnit;
}
