import { z } from "zod";
import { LOCALES, type Locale } from "../locales";
import { toLatinDigits } from "../utils/digits";
import { phoneSchema } from "./common";

/** "YYYY-MM-DD" (Gregorian), Persian digits accepted. */
export const isoDateSchema = z
  .string()
  .trim()
  .transform((v) => toLatinDigits(v))
  .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "validation.date_invalid"));

/** "HH:MM" 24h, Persian digits accepted. */
export const timeOfDaySchema = z
  .string()
  .trim()
  .transform((v) => toLatinDigits(v))
  .pipe(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "validation.time_invalid"));

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" || v === null ? undefined : v), schema.optional());

/**
 * Website booking request (master prompt C1/D1). Bot checks without CAPTCHA:
 * `company` is a honeypot field hidden from people, `elapsedMs` is how long the form was open.
 */
export const appointmentRequestSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "validation.name_too_short")
    .max(80, "validation.name_too_long")
    .regex(/\p{L}/u, "validation.name_too_short"),
  phone: phoneSchema,
  preferredDate: optional(isoDateSchema),
  preferredTime: optional(timeOfDaySchema),
  reason: optional(z.string().trim().max(120)),
  /** Doctor and service picked on the website (optional: "any doctor"). */
  doctorId: optional(z.uuid("validation.doctor_not_found")),
  serviceId: optional(z.uuid("validation.service_not_found")),
  notes: optional(z.string().trim().max(500, "validation.notes_too_long")),
  locale: z.enum(LOCALES).default("fa"),
  company: z.string().max(200).optional(),
  elapsedMs: z.number().int().nonnegative().optional(),
});
export type AppointmentRequestInput = z.input<typeof appointmentRequestSchema>;
export type AppointmentRequestData = z.output<typeof appointmentRequestSchema>;

export interface AppointmentRequestCreated {
  /** e.g. "WR14050007". Null only when a bot check silently dropped the request. */
  requestNo: string | null;
  status: "pending";
}

// ───────────── Public website content (published only) ─────────────

export interface PublicMedia {
  id: string;
  url: string;
  width: number | null;
  height: number | null;
  alt: string;
}

export interface OpeningDay {
  /** 0 = Sunday … 6 = Saturday */
  weekday: number;
  /** "HH:MM" in clinic time; null with closed=true */
  open: string | null;
  close: string | null;
  closed?: boolean;
}

export interface PublicSiteSettings {
  contact: { phone: string; whatsapp: string; email: string };
  address: string;
  openingHours: { days: OpeningDay[]; note: string | null };
  /** query: what to search on the map when there are no coordinates (English address). */
  map: { lat: number | null; lng: number | null; zoom: number; directionsUrl: string; query: string };
  social: { facebook: string; instagram: string; youtube: string };
}

export interface PublicSection {
  key: string;
  type: string;
  data: Record<string, unknown>;
  /** Images placed in the section, by slot name ("photo", "secondary"…), already resolved. */
  media: Record<string, PublicMedia>;
  // Shape depends on the section type (hero, booking, …).
  content: Record<string, unknown>;
}

export interface PublicPage {
  slug: string;
  seo: { title: string; description: string; shareImage: PublicMedia | null } | null;
  sections: PublicSection[];
}

export interface PublicService {
  slug: string;
  icon: string | null;
  media: PublicMedia | null;
  title: string;
  summary: string | null;
  body: string | null;
}

export interface PublicCredential {
  kind: "qualification" | "membership";
  code: string;
  title: string;
}

export interface PublicFaq {
  id: string;
  question: string;
  answer: string;
}

export interface PublicSite {
  locale: Locale;
  /** Last publish time of anything on the site (ISO). */
  updatedAt: string;
  settings: PublicSiteSettings;
  /** Site-wide blocks: doctor, badge, footer, not_found. */
  globals: Record<string, Record<string, unknown>>;
  pages: Record<string, PublicPage>;
  services: PublicService[];
  credentials: PublicCredential[];
  faqs: PublicFaq[];
}
