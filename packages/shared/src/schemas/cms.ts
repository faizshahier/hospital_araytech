import { z } from "zod";
import { LOCALES, type Locale } from "../locales";
import { normalizePhone } from "../utils/phone";
import { uuidSchema } from "./common";

/**
 * Website CMS inputs (master prompt D2). Every text exists in fa, ps and en; editors save drafts, a publish
 * makes the whole draft live and stores a revision.
 */

const perLocale = <T extends z.ZodType>(schema: T) =>
  z.object({ fa: schema.optional(), ps: schema.optional(), en: schema.optional() });

export const localizedTextSchema = perLocale(z.string().max(5000));
export type LocalizedText = z.infer<typeof localizedTextSchema>;

const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "validation.url_invalid");

/** Phone for the website: empty, or valid (stored E.164). */
const optionalPhone = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (!v) return "";
    const e164 = normalizePhone(v);
    if (!e164) {
      ctx.addIssue({ code: "custom", message: "validation.phone_invalid" });
      return z.NEVER;
    }
    return e164;
  });

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "validation.slug_invalid")
  .max(80);

export const reorderSchema = z.object({ ids: z.array(uuidSchema).min(1).max(200) });
export type ReorderInput = z.infer<typeof reorderSchema>;

// ───────────── Pages and sections ─────────────

export const updateSectionSchema = z.object({
  isVisible: z.boolean().optional(),
  /** Non-translatable settings, e.g. { media: { photo: "<mediaId>" }, icons: [...] } */
  data: z.record(z.string(), z.unknown()).optional(),
  /** Draft content per language (same shape in every language). */
  translations: perLocale(z.record(z.string(), z.unknown())).optional(),
});
export type UpdateSectionInput = z.infer<typeof updateSectionSchema>;

export const seoEntrySchema = z.object({
  title: z.string().trim().max(120, "validation.too_long"),
  description: z.string().trim().max(320, "validation.too_long").default(""),
  shareImageId: uuidSchema.nullable().default(null),
});
export const updateSeoSchema = perLocale(seoEntrySchema);
export type UpdateSeoInput = z.infer<typeof updateSeoSchema>;

// ───────────── Services, FAQ, credentials ─────────────

export const serviceInputSchema = z.object({
  slug: slugSchema,
  icon: z.string().trim().max(40).nullable().default(null),
  mediaId: uuidSchema.nullable().default(null),
  isVisible: z.boolean().default(true),
  translations: perLocale(
    z.object({
      title: z.string().trim().max(120),
      summary: z.string().trim().max(600).default(""),
      body: z.string().trim().max(8000).default(""),
    }),
  ),
});
export type ServiceInput = z.infer<typeof serviceInputSchema>;

export const faqInputSchema = z.object({
  isVisible: z.boolean().default(true),
  translations: perLocale(
    z.object({ question: z.string().trim().max(300), answer: z.string().trim().max(3000) }),
  ),
});
export type FaqInput = z.infer<typeof faqInputSchema>;

export const credentialInputSchema = z.object({
  kind: z.enum(["qualification", "membership"]),
  code: z.string().trim().min(1, "validation.required").max(20),
  isVisible: z.boolean().default(true),
  translations: perLocale(z.object({ title: z.string().trim().max(200) })),
});
export type CredentialInput = z.infer<typeof credentialInputSchema>;

// ───────────── Clinic information (site settings) ─────────────

const timeOrNull = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "validation.time_invalid")
  .nullable();

export const SITE_SETTING_SCHEMAS = {
  contact: z.object({
    phone: optionalPhone,
    whatsapp: optionalPhone,
    email: z.string().trim().max(254).refine((v) => v === "" || z.email().safeParse(v).success, "validation.email_invalid"),
  }),
  address: localizedTextSchema,
  opening_hours: z.object({
    days: z
      .array(z.object({ weekday: z.number().int().min(0).max(6), open: timeOrNull, close: timeOrNull, closed: z.boolean().default(false) }))
      .max(7),
    note: localizedTextSchema,
  }),
  map: z.object({
    lat: z.number().min(-90).max(90).nullable(),
    lng: z.number().min(-180).max(180).nullable(),
    zoom: z.number().int().min(1).max(20).default(16),
    directionsUrl: optionalUrl.default(""),
    query: z.string().trim().max(200).default(""),
  }),
  social: z.object({ facebook: optionalUrl.default(""), instagram: optionalUrl.default(""), youtube: optionalUrl.default("") }),
} as const;
export type SiteSettingKey = keyof typeof SITE_SETTING_SCHEMAS;
export const SITE_SETTING_KEYS = Object.keys(SITE_SETTING_SCHEMAS) as SiteSettingKey[];

// ───────────── Media and publishing ─────────────

export const cropSchema = z.object({
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  width: z.number().int().min(16),
  height: z.number().int().min(16),
});
export type CropInput = z.infer<typeof cropSchema>;

export const updateMediaSchema = z.object({
  altText: localizedTextSchema.optional(),
  crop: cropSchema.nullable().optional(),
});
export type UpdateMediaInput = z.infer<typeof updateMediaSchema>;

export const publishSchema = z.object({ note: z.string().trim().max(200).optional() });
export type PublishInput = z.infer<typeof publishSchema>;

// ───────────── Shapes returned by the CMS API ─────────────

export type PerLocale<T> = Partial<Record<Locale, T>>;

export interface CmsMedia {
  id: string;
  url: string;
  thumbUrl: string;
  width: number | null;
  height: number | null;
  originalWidth: number | null;
  originalHeight: number | null;
  sizeBytes: number;
  altText: PerLocale<string>;
  crop: CropInput | null;
  createdAt: string;
}

export interface CmsSection {
  id: string;
  key: string;
  type: string;
  sortOrder: number;
  isVisible: boolean;
  data: Record<string, unknown>;
  translations: PerLocale<Record<string, unknown>>;
}

export interface CmsPage {
  id: string;
  slug: string;
  sections: CmsSection[];
  seo: PerLocale<{ title: string; description: string; shareImageId: string | null }>;
}

export interface CmsService {
  id: string;
  slug: string;
  icon: string | null;
  mediaId: string | null;
  sortOrder: number;
  isVisible: boolean;
  translations: PerLocale<{ title: string; summary: string; body: string }>;
}

export interface CmsFaq {
  id: string;
  sortOrder: number;
  isVisible: boolean;
  translations: PerLocale<{ question: string; answer: string }>;
}

export interface CmsCredential {
  id: string;
  kind: "qualification" | "membership";
  code: string;
  sortOrder: number;
  isVisible: boolean;
  translations: PerLocale<{ title: string }>;
}

/** The whole editable website. A publish stores this document as a revision. */
export interface CmsDocument {
  pages: CmsPage[];
  services: CmsService[];
  faqs: CmsFaq[];
  credentials: CmsCredential[];
  settings: Record<string, unknown>;
}

export interface CmsRevisionSummary {
  id: string;
  note: string | null;
  createdAt: string;
  createdBy: string | null;
  isCurrent: boolean;
}

export interface CmsOverview {
  /** Number of items that differ from the live website. */
  pendingChanges: number;
  changed: { kind: string; id: string; label: string }[];
  lastPublishedAt: string | null;
  counts: { pages: number; services: number; faqs: number; credentials: number; media: number };
  missingTranslations: number;
}

export const LOCALE_LIST: readonly Locale[] = LOCALES;
