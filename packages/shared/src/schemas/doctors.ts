import { z } from "zod";
import { moneySchema } from "./billing";
import { slugSchema } from "./cms";
import { phoneSchema } from "./common";
import type { PublicMedia } from "./public";

const text = (max: number) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim() : (v ?? "")), z.string().max(max, "validation.too_long"));
const localized = (max: number) => z.object({ en: text(max), fa: text(max), ps: text(max) });
const blankToNull = (v: unknown) => (v === "" || v === undefined ? null : v);

/** Turn an English name into a website slug ("Dr. Ahmad Karimi" -> "dr-ahmad-karimi"). */
export function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "doctor"
  );
}

/** Create or fully replace a doctor (PUT semantics: every field is sent). */
export const doctorInputSchema = z.object({
  nameLatin: z
    .string()
    .trim()
    .min(2, "validation.name_too_short")
    .max(120, "validation.too_long")
    .regex(/^[\x20-\x7E]+$/, "validation.latin_only"),
  nameLocal: z.object({ fa: text(120), ps: text(120) }),
  professionalTitle: localized(120).default({ en: "", fa: "", ps: "" }),
  slug: z.preprocess(blankToNull, slugSchema.nullable()).default(null),
  photoMediaId: z.preprocess(blankToNull, z.uuid().nullable()).default(null),
  phone: z.preprocess(blankToNull, phoneSchema.nullable()).default(null),
  address: z.preprocess(blankToNull, z.string().trim().max(300, "validation.too_long").nullable()).default(null),
  bio: localized(3000).default({ en: "", fa: "", ps: "" }),
  qualifications: localized(3000).default({ en: "", fa: "", ps: "" }),
  experienceYears: z.preprocess(blankToNull, z.coerce.number().int("validation.invalid").min(0, "validation.invalid").max(70, "validation.invalid").nullable()).default(null),
  /** First one is the main specialty. */
  specialtyIds: z.array(z.uuid()).max(10).default([]),
  services: z
    .array(z.object({ serviceId: z.uuid("validation.service_not_found"), price: z.preprocess(blankToNull, moneySchema.nullable()) }))
    .max(100)
    .refine((list) => new Set(list.map((s) => s.serviceId)).size === list.length, "validation.duplicate")
    .default([]),
  /** Staff account the doctor signs in with (sees their own appointments). */
  userId: z.preprocess(blankToNull, z.uuid().nullable()).default(null),
  isActive: z.boolean().default(true),
  showOnWebsite: z.boolean().default(true),
  onlineBooking: z.boolean().default(true),
  displayOrder: z.coerce.number().int().min(0).max(9999).default(0),
});
export type DoctorInput = z.input<typeof doctorInputSchema>;
export type DoctorData = z.output<typeof doctorInputSchema>;

export const DOCTOR_STATUS_FILTERS = ["active", "inactive", "available", "unavailable"] as const;
export type DoctorStatusFilter = (typeof DOCTOR_STATUS_FILTERS)[number];

export const doctorListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
  q: z.string().trim().max(100).optional(),
  specialtyId: z.uuid().optional(),
  /** active / inactive (set by hand); available / unavailable (works today, not on leave). */
  status: z.enum(DOCTOR_STATUS_FILTERS).optional(),
});
export type DoctorListQuery = z.infer<typeof doctorListQuerySchema>;

export const specialtyInputSchema = z.object({
  name: z.object({
    en: z.string().trim().min(2, "validation.name_too_short").max(80, "validation.too_long"),
    fa: text(80),
    ps: text(80),
  }),
});
export type SpecialtyInput = z.input<typeof specialtyInputSchema>;
export type SpecialtyData = z.output<typeof specialtyInputSchema>;

/** Public slots query (website booking form). */
export const publicSlotsQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "validation.date_invalid"),
  serviceId: z.uuid().optional(),
});

// ───────────── Shapes returned by the API ─────────────

export interface SpecialtyView {
  id: string;
  key: string;
  name: Record<string, string>;
  doctorCount: number;
}

/** "available": works today and is not on leave now; "off_today": no working hours today; "on_leave": time off now. */
export type DoctorAvailability = "available" | "off_today" | "on_leave" | "inactive";

export interface DoctorSummary {
  id: string;
  slug: string | null;
  nameLatin: string;
  nameLocal: Record<string, string>;
  professionalTitle: Record<string, string>;
  photoUrl: string | null;
  thumbUrl: string | null;
  specialties: { id: string; name: Record<string, string> }[];
  serviceCount: number;
  isActive: boolean;
  showOnWebsite: boolean;
  onlineBooking: boolean;
  availability: DoctorAvailability;
  /** Today's working hours in Kabul (minutes after midnight). */
  todayHours: { startMinute: number; endMinute: number }[];
  upcomingAppointments: number;
}

export interface DoctorDetail extends DoctorSummary {
  phone: string | null;
  address: string | null;
  bio: Record<string, string>;
  qualifications: Record<string, string>;
  experienceYears: number | null;
  photoMediaId: string | null;
  userId: string | null;
  user: { id: string; fullName: string; email: string } | null;
  displayOrder: number;
  specialtyIds: string[];
  services: {
    serviceId: string;
    code: string;
    name: string;
    nameLocal: Record<string, string | null>;
    category: string | null;
    defaultPrice: string;
    price: string | null;
    durationMinutes: number | null;
    isActive: boolean;
  }[];
  schedule: { id: string; weekday: number; startMinute: number; endMinute: number; slotMinutes: number; isActive: boolean }[];
  /** Counts used to decide between archive and permanent removal. */
  history: { appointments: number; visits: number; prescriptions: number };
}

/** Doctor as shown on the public website (published fields only, one language). */
export interface PublicDoctor {
  id: string;
  slug: string;
  name: string;
  nameLatin: string;
  title: string;
  photo: PublicMedia | null;
  specialties: string[];
  bio: string;
  qualifications: string;
  experienceYears: number | null;
  /** Active weekly hours (Kabul), for "working days" on the profile and the booking calendar. */
  schedule: { weekday: number; startMinute: number; endMinute: number }[];
  services: { id: string; name: string; description: string; durationMinutes: number | null }[];
  onlineBooking: boolean;
}

export interface PublicSlot {
  startsAt: string;
  /** "HH:MM" in Kabul */
  time: string;
}
