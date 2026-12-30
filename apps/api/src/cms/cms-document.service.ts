import { Injectable } from "@nestjs/common";
import {
  LOCALES,
  type CmsCredential,
  type CmsDocument,
  type CmsFaq,
  type CmsPage,
  type CmsService,
  type Locale,
  type OpeningDay,
  type PerLocale,
  type PublicMedia,
  type PublicPage,
  type PublicSite,
} from "@arya-hms/shared";
import { env } from "../config/env";
import { PrismaService } from "../prisma/prisma.service";

type Json = Record<string, unknown>;
const asObject = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
/** Pick the locale's value from a { en, fa, ps } object (falls back to Dari, then English). */
export const localized = (v: unknown, locale: Locale): string => {
  if (typeof v === "string") return v;
  const o = asObject(v);
  return str(o[locale]) || str(o.fa) || str(o.en);
};

export type DocumentMode = "draft" | "published";

interface MediaRow {
  id: string;
  storageKey: string;
  width: number | null;
  height: number | null;
  altText: unknown;
}

/** Public URL of a stored file (served by GET /public/media/* or a CDN in front of it). */
export function mediaUrl(storageKey: string): string {
  return `${env.PUBLIC_MEDIA_BASE_URL.replace(/\/$/, "")}/${storageKey}`;
}

/**
 * The editable website as one document. "draft" = what editors see and preview; "published" = what the
 * per-row published snapshots say (used before the first CMS publish). Rendering a document gives the
 * PublicSite the website reads.
 */
@Injectable()
export class CmsDocumentService {
  constructor(private readonly prisma: PrismaService) {}

  /** Loads the document for the current request's clinic. */
  async load(mode: DocumentMode): Promise<CmsDocument> {
    const db = this.prisma.db;
    const live = mode === "published" ? { state: "published" as const } : {};
    const [pages, services, faqs, credentials, settings] = await Promise.all([
      db.page.findMany({
        where: live,
        orderBy: { sortOrder: "asc" },
        include: {
          sections: { where: { ...live, deletedAt: null }, orderBy: { sortOrder: "asc" }, include: { translations: true } },
          seo: true,
        },
      }),
      db.servicePublic.findMany({ where: live, orderBy: { sortOrder: "asc" }, include: { translations: true } }),
      db.faq.findMany({ where: live, orderBy: { sortOrder: "asc" }, include: { translations: true } }),
      db.credential.findMany({ where: live, orderBy: [{ kind: "asc" }, { sortOrder: "asc" }], include: { translations: true } }),
      db.siteSetting.findMany({ where: live }),
    ]);

    // Published snapshots are normalized to exactly the draft's shape (missing fields filled with their
    // empty values), so "unpublished changes" only counts real differences.
    const pick = <T>(row: { published: unknown }, draft: T): T | undefined => {
      if (mode === "draft") return draft;
      if (!row.published) return undefined;
      const published = row.published as Record<string, unknown>;
      if (draft && typeof draft === "object" && !Array.isArray(draft)) {
        const shaped: Record<string, unknown> = {};
        for (const [k, empty] of Object.entries(draft as Record<string, unknown>)) {
          const v = published[k];
          shaped[k] = v === undefined || v === null ? (typeof empty === "string" ? "" : null) : v;
        }
        // Free-form section content keeps every published key.
        return (Object.keys(published).some((k) => !(k in (draft as object))) ? published : shaped) as T;
      }
      return published as T;
    };
    const perLocale = <R extends { locale: Locale; published: unknown }, T>(rows: R[], draft: (r: R) => T): PerLocale<T> => {
      const out: PerLocale<T> = {};
      for (const r of rows) {
        const v = pick(r, draft(r));
        if (v !== undefined) out[r.locale] = v;
      }
      return out;
    };

    return {
      pages: pages.map(
        (p): CmsPage => ({
          id: p.id,
          slug: p.slug,
          sections: p.sections.map((s) => ({
            id: s.id,
            key: s.key,
            type: s.type,
            sortOrder: s.sortOrder,
            isVisible: s.isVisible,
            data: asObject(s.data),
            translations: perLocale(s.translations, (t) => asObject(t.content)),
          })),
          seo: perLocale(p.seo, (s) => ({ title: s.title, description: s.description ?? "", shareImageId: s.shareImageId })),
        }),
      ),
      services: services.map(
        (s): CmsService => ({
          id: s.id,
          slug: s.slug,
          icon: s.icon,
          mediaId: s.mediaId,
          sortOrder: s.sortOrder,
          isVisible: s.isVisible,
          translations: perLocale(s.translations, (t) => ({ title: t.title, summary: t.summary ?? "", body: t.body ?? "" })),
        }),
      ),
      faqs: faqs.map(
        (f): CmsFaq => ({
          id: f.id,
          sortOrder: f.sortOrder,
          isVisible: f.isVisible,
          translations: perLocale(f.translations, (t) => ({ question: t.question, answer: t.answer })),
        }),
      ),
      credentials: credentials.map(
        (c): CmsCredential => ({
          id: c.id,
          kind: c.kind,
          code: c.code,
          sortOrder: c.sortOrder,
          isVisible: c.isVisible,
          translations: perLocale(c.translations, (t) => ({ title: t.title })),
        }),
      ),
      settings: Object.fromEntries(
        settings.map((s) => [s.key, mode === "draft" ? s.value : (s.published ?? s.value)]),
      ),
    };
  }

  /** Every media id the document points at (sections, services, share images). */
  static mediaIds(doc: CmsDocument): string[] {
    const ids = new Set<string>();
    for (const p of doc.pages) {
      for (const s of p.sections) for (const id of Object.values(asObject(s.data.media))) if (typeof id === "string") ids.add(id);
      for (const l of LOCALES) if (p.seo[l]?.shareImageId) ids.add(p.seo[l]!.shareImageId!);
    }
    for (const s of doc.services) if (s.mediaId) ids.add(s.mediaId);
    return [...ids];
  }

  /** Turn a document into what the website renders for one language (visible items only). */
  async render(doc: CmsDocument, locale: Locale, updatedAt: Date | null): Promise<PublicSite> {
    const ids = CmsDocumentService.mediaIds(doc);
    const rows: MediaRow[] = ids.length
      ? await this.prisma.db.mediaAsset.findMany({
          where: { id: { in: ids }, isPrivate: false },
          select: { id: true, storageKey: true, width: true, height: true, altText: true },
        })
      : [];
    const byId = new Map(rows.map((r) => [r.id, r]));
    const media = (id: string | null | undefined): PublicMedia | null => {
      const row = id ? byId.get(id) : undefined;
      if (!row) return null;
      return { id: row.id, url: mediaUrl(row.storageKey), width: row.width, height: row.height, alt: localized(row.altText, locale) };
    };

    const pages: Record<string, PublicPage> = {};
    let globals: Record<string, Json> = {};
    for (const page of doc.pages) {
      const sections = page.sections
        .filter((s) => s.isVisible && s.translations[locale])
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((s) => {
          const slots: Record<string, PublicMedia> = {};
          for (const [slot, id] of Object.entries(asObject(s.data.media))) {
            const m = typeof id === "string" ? media(id) : null;
            if (m) slots[slot] = m;
          }
          return { key: s.key, type: s.type, data: s.data, media: slots, content: s.translations[locale]! };
        });
      if (page.slug === "_global") {
        globals = Object.fromEntries(sections.map((s) => [s.key, s.content]));
        continue;
      }
      const seo = page.seo[locale];
      pages[page.slug] = {
        slug: page.slug,
        seo: seo ? { title: seo.title, description: seo.description, shareImage: media(seo.shareImageId) } : null,
        sections,
      };
    }

    const settings = doc.settings;
    const contact = asObject(settings.contact);
    const hours = asObject(settings.opening_hours);
    const map = asObject(settings.map);
    const social = asObject(settings.social);

    return {
      locale,
      updatedAt: (updatedAt ?? new Date(0)).toISOString(),
      settings: {
        contact: { phone: str(contact.phone), whatsapp: str(contact.whatsapp), email: str(contact.email) },
        address: localized(settings.address, locale),
        openingHours: {
          days: Array.isArray(hours.days) ? (hours.days as OpeningDay[]) : [],
          note: localized(hours.note, locale) || null,
        },
        map: {
          lat: typeof map.lat === "number" ? map.lat : null,
          lng: typeof map.lng === "number" ? map.lng : null,
          zoom: typeof map.zoom === "number" ? map.zoom : 16,
          directionsUrl: str(map.directionsUrl),
          query: str(map.query) || localized(settings.address, "en"),
        },
        social: { facebook: str(social.facebook), instagram: str(social.instagram), youtube: str(social.youtube) },
      },
      globals,
      pages,
      services: doc.services
        .filter((s) => s.isVisible && s.translations[locale]?.title)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((s) => {
          const t = s.translations[locale]!;
          return { slug: s.slug, icon: s.icon, media: media(s.mediaId), title: t.title, summary: t.summary || null, body: t.body || null };
        }),
      credentials: doc.credentials
        .filter((c) => c.isVisible)
        .sort((a, b) => (a.kind === b.kind ? a.sortOrder - b.sortOrder : a.kind.localeCompare(b.kind)))
        .map((c) => ({ kind: c.kind, code: c.code, title: c.translations[locale]?.title || c.code })),
      faqs: doc.faqs
        .filter((f) => f.isVisible && f.translations[locale]?.question)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((f) => ({ id: f.id, question: f.translations[locale]!.question, answer: f.translations[locale]!.answer })),
    };
  }
}
