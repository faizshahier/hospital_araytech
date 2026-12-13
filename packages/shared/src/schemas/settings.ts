import { z } from "zod";
import { DIGIT_STYLE, TEMPERATURE_UNIT } from "../enums";

const text = (max: number) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim() : (v ?? "")), z.string().max(max, "validation.too_long"));

const prefix = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{1,5}$/, "validation.prefix_invalid");

/** Printed-document header and footer (prescriptions, bills). Shown in English, plus the Dari doctor name. */
export const letterheadSchema = z.object({
  doctorNameEn: text(120),
  doctorNameFa: text(120),
  specialtyEn: text(120),
  specialtyFa: text(120),
  logoMediaId: z.preprocess((v) => (v === "" ? null : (v ?? null)), z.uuid().nullable()),
  phones: z.array(z.string().trim().min(5, "validation.phone_invalid").max(30)).max(4).default([]),
  address: text(200),
  email: z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.union([z.literal(""), z.email("validation.email_invalid")])),
  social: text(200),
});

export const clinicSettingsSchema = z.object({
  clinicName: z.string().trim().min(2, "validation.name_too_short").max(120),
  temperatureUnit: z.enum(TEMPERATURE_UNIT),
  defaultDigitStyle: z.enum(DIGIT_STYLE),
  patientCodePrefix: prefix,
  visitNoPrefix: prefix,
  receiptPrefix: prefix,
  letterhead: letterheadSchema,
});
export type ClinicSettingsInput = z.input<typeof clinicSettingsSchema>;

export interface ClinicSettingsView {
  clinicName: string;
  currency: string;
  timeZone: string;
  temperatureUnit: "C" | "F";
  defaultDigitStyle: "latin" | "persian";
  patientCodePrefix: string;
  visitNoPrefix: string;
  receiptPrefix: string;
  letterhead: z.output<typeof letterheadSchema>;
  logoUrl: string | null;
}

// ───────────── Staff notifications (in-app only) ─────────────

export const NOTIFICATION_TYPES = ["appointment_request.created", "payment.received", "report.ready"] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationView {
  id: string;
  type: NotificationType;
  /** Parameters for the translated text — never medical details. */
  params: Record<string, string | number>;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
}

export const markNotificationsSchema = z.object({ ids: z.array(z.uuid()).max(200).optional(), all: z.boolean().optional() });

// ───────────── Audit log viewer ─────────────

export const auditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  source: z.enum(["audit", "activity"]).default("audit"),
  action: z.string().trim().max(60).optional(),
  entityType: z.string().trim().max(60).optional(),
  actorId: z.uuid().optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export interface AuditRow {
  id: string;
  at: string;
  actor: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  details: unknown;
  ip: string | null;
}
