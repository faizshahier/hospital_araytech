import { Injectable } from "@nestjs/common";
import {
  LOCALES,
  SITE_SETTING_SCHEMAS,
  type CmsDocument,
  type CmsOverview,
  type CredentialInput,
  type FaqInput,
  type Locale,
  type ServiceInput,
  type SiteSettingKey,
  type UpdateSectionInput,
  type UpdateSeoInput,
} from "@arya-hms/shared";
import { softDelete, type Prisma } from "@arya-hms/db";
import { AppError } from "../common/app-error";
import type { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { PublicSiteService } from "../public/public-site.service";
import { CmsDocumentService } from "./cms-document.service";

type Json = Prisma.InputJsonValue;

/** Stable JSON (sorted keys) so two documents can be compared item by item. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((value as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/** Count text fields that are filled in some language but empty in another. */
function countMissing(values: Partial<Record<Locale, unknown>>): number {
  const leaves = new Map<string, Partial<Record<Locale, string>>>();
  const walk = (v: unknown, path: string, locale: Locale) => {
    if (typeof v === "string") {
      const entry = leaves.get(path) ?? {};
      entry[locale] = v;
      leaves.set(path, entry);
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`, locale));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`, locale);
  };
  for (const l of LOCALES) walk(values[l], "", l);
  let missing = 0;
  for (const entry of leaves.values()) {
    const filled = LOCALES.filter((l) => entry[l]?.trim());
    if (filled.length && filled.length < LOCALES.length) missing += LOCALES.length - filled.length;
  }
  return missing;
}

/** Editing the draft website. Nothing here changes the public site until a publish. */
@Injectable()
export class CmsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: CmsDocumentService,
    private readonly site: PublicSiteService,
  ) {}

  draft(): Promise<CmsDocument> {
    return this.documents.load("draft");
  }

  async overview(): Promise<CmsOverview> {
    const [draft, published, media] = await Promise.all([
      this.documents.load("draft"),
      this.site.publishedDocument(),
      this.prisma.db.mediaAsset.count({ where: { isPrivate: false } }),
    ]);
    const changed: CmsOverview["changed"] = [];
    const compare = <T extends { id: string }>(kind: string, a: T[], b: T[], label: (x: T) => string) => {
      const before = new Map(b.map((x) => [x.id, stable(x)]));
      for (const x of a) if (before.get(x.id) !== stable(x)) changed.push({ kind, id: x.id, label: label(x) });
      const now = new Set(a.map((x) => x.id));
      for (const x of b) if (!now.has(x.id)) changed.push({ kind, id: x.id, label: label(x) });
    };
    const sections = (d: CmsDocument) => d.pages.flatMap((p) => p.sections.map((s) => ({ ...s, page: p.slug })));
    compare("section", sections(draft), sections(published.doc), (s) => `${s.page} / ${s.key}`);
    compare(
      "seo",
      draft.pages.map((p) => ({ id: p.id, slug: p.slug, seo: p.seo })),
      published.doc.pages.map((p) => ({ id: p.id, slug: p.slug, seo: p.seo })),
      (p) => p.slug,
    );
    compare("service", draft.services, published.doc.services, (s) => s.translations.fa?.title || s.slug);
    compare("faq", draft.faqs, published.doc.faqs, (f) => f.translations.fa?.question || f.id);
    compare("credential", draft.credentials, published.doc.credentials, (c) => c.code);
    const settingRows = (d: CmsDocument) => Object.entries(d.settings).map(([id, value]) => ({ id, value }));
    compare("setting", settingRows(draft), settingRows(published.doc), (s) => s.id);

    let missingTranslations = 0;
    for (const p of draft.pages) for (const s of p.sections) missingTranslations += countMissing(s.translations);
    for (const s of draft.services) missingTranslations += countMissing(s.translations);
    for (const f of draft.faqs) missingTranslations += countMissing(f.translations);
    for (const c of draft.credentials) missingTranslations += countMissing(c.translations);

    return {
      pendingChanges: changed.length,
      changed,
      lastPublishedAt: published.at?.toISOString() ?? null,
      counts: {
        pages: draft.pages.filter((p) => p.slug !== "_global").length,
        services: draft.services.length,
        faqs: draft.faqs.length,
        credentials: draft.credentials.length,
        media,
      },
      missingTranslations,
    };
  }

  // ───────────── Sections and SEO ─────────────

  async updateSection(id: string, input: UpdateSectionInput, actor: AuthUser) {
    const section = await this.prisma.db.pageSection.findUnique({ where: { id }, select: { id: true } });
    if (!section) throw AppError.notFound();
    await this.prisma.db.$transaction(async (tx) => {
      await tx.pageSection.update({
        where: { id },
        data: {
          ...(input.isVisible !== undefined ? { isVisible: input.isVisible } : {}),
          ...(input.data ? { data: input.data as Json } : {}),
          updatedById: actor.id,
        },
      });
      for (const locale of LOCALES) {
        const content = input.translations?.[locale];
        if (!content) continue;
        await tx.sectionTranslation.upsert({
          where: { sectionId_locale: { sectionId: id, locale } },
          create: { sectionId: id, locale, content: content as Json, createdById: actor.id } as Prisma.SectionTranslationUncheckedCreateInput,
          update: { content: content as Json, updatedById: actor.id },
        });
      }
    });
  }

  async reorderSections(pageId: string, ids: string[]) {
    const rows = await this.prisma.db.pageSection.findMany({ where: { pageId }, select: { id: true } });
    const own = new Set(rows.map((r) => r.id));
    if (ids.length !== own.size || ids.some((id) => !own.has(id))) throw AppError.validation([{ path: "ids", message: "validation.invalid" }]);
    await this.prisma.db.$transaction(ids.map((id, i) => this.prisma.db.pageSection.update({ where: { id }, data: { sortOrder: i } })));
  }

  async updateSeo(pageId: string, input: UpdateSeoInput, actor: AuthUser) {
    const page = await this.prisma.db.page.findUnique({ where: { id: pageId }, select: { id: true } });
    if (!page) throw AppError.notFound();
    await this.assertMedia(LOCALES.map((l) => input[l]?.shareImageId).filter((x): x is string => !!x));
    for (const locale of LOCALES) {
      const entry = input[locale];
      if (!entry) continue;
      await this.prisma.db.seoMetadata.upsert({
        where: { pageId_locale: { pageId, locale } },
        create: { pageId, locale, ...entry, createdById: actor.id } as Prisma.SeoMetadataUncheckedCreateInput,
        update: { ...entry, updatedById: actor.id },
      });
    }
  }

  private async assertMedia(ids: string[]) {
    if (!ids.length) return;
    const found = await this.prisma.db.mediaAsset.count({ where: { id: { in: ids }, isPrivate: false } });
    if (found !== new Set(ids).size) throw AppError.validation([{ path: "mediaId", message: "validation.media_not_found" }]);
  }

  // ───────────── Services, FAQ, credentials (shared helpers) ─────────────

  private async nextSort(model: "servicePublic" | "faq" | "credential"): Promise<number> {
    const delegate = this.prisma.db[model] as unknown as { aggregate: (a: unknown) => Promise<{ _max: { sortOrder: number | null } }> };
    const agg = await delegate.aggregate({ _max: { sortOrder: true } });
    return (agg._max.sortOrder ?? -1) + 1;
  }

  async reorder(model: "servicePublic" | "faq" | "credential", ids: string[]) {
    const delegate = this.prisma.db[model] as unknown as {
      findMany: (a: unknown) => Promise<{ id: string }[]>;
      update: (a: unknown) => Prisma.PrismaPromise<unknown>;
    };
    const rows = await delegate.findMany({ select: { id: true } });
    const own = new Set(rows.map((r) => r.id));
    if (ids.some((id) => !own.has(id))) throw AppError.validation([{ path: "ids", message: "validation.invalid" }]);
    await this.prisma.db.$transaction(ids.map((id, i) => delegate.update({ where: { id }, data: { sortOrder: i } })));
  }

  async remove(model: "ServicePublic" | "Faq" | "Credential", id: string, actor: AuthUser) {
    const count = await softDelete(this.prisma.db as never, model, { id }, actor.id);
    if (!count) throw AppError.notFound();
  }

  async saveService(id: string | null, input: ServiceInput, actor: AuthUser) {
    await this.assertMedia(input.mediaId ? [input.mediaId] : []);
    const clash = await this.prisma.db.servicePublic.findFirst({ where: { slug: input.slug, ...(id ? { id: { not: id } } : {}) } });
    if (clash) throw AppError.conflict([{ path: "slug", message: "validation.slug_taken" }]);
    const fields = { slug: input.slug, icon: input.icon, mediaId: input.mediaId, isVisible: input.isVisible };
    const serviceId =
      id ??
      (
        await this.prisma.db.servicePublic.create({
          data: { ...fields, sortOrder: await this.nextSort("servicePublic"), createdById: actor.id } as Prisma.ServicePublicUncheckedCreateInput,
        })
      ).id;
    if (id) {
      const res = await this.prisma.db.servicePublic.updateMany({ where: { id }, data: { ...fields, updatedById: actor.id } });
      if (!res.count) throw AppError.notFound();
    }
    for (const locale of LOCALES) {
      const t = input.translations[locale];
      if (!t) continue;
      await this.prisma.db.serviceTranslation.upsert({
        where: { serviceId_locale: { serviceId, locale } },
        create: { serviceId, locale, ...t, createdById: actor.id } as Prisma.ServiceTranslationUncheckedCreateInput,
        update: { ...t, updatedById: actor.id },
      });
    }
    return { id: serviceId };
  }

  async saveFaq(id: string | null, input: FaqInput, actor: AuthUser) {
    const faqId =
      id ??
      (
        await this.prisma.db.faq.create({
          data: { isVisible: input.isVisible, sortOrder: await this.nextSort("faq"), createdById: actor.id } as Prisma.FaqUncheckedCreateInput,
        })
      ).id;
    if (id) {
      const res = await this.prisma.db.faq.updateMany({ where: { id }, data: { isVisible: input.isVisible, updatedById: actor.id } });
      if (!res.count) throw AppError.notFound();
    }
    for (const locale of LOCALES) {
      const t = input.translations[locale];
      if (!t) continue;
      await this.prisma.db.faqTranslation.upsert({
        where: { faqId_locale: { faqId, locale } },
        create: { faqId, locale, ...t, createdById: actor.id } as Prisma.FaqTranslationUncheckedCreateInput,
        update: { ...t, updatedById: actor.id },
      });
    }
    return { id: faqId };
  }

  async saveCredential(id: string | null, input: CredentialInput, actor: AuthUser) {
    const fields = { kind: input.kind, code: input.code, isVisible: input.isVisible };
    const clash = await this.prisma.db.credential.findFirst({ where: { kind: input.kind, code: input.code, ...(id ? { id: { not: id } } : {}) } });
    if (clash) throw AppError.conflict([{ path: "code", message: "validation.code_taken" }]);
    const credentialId =
      id ??
      (
        await this.prisma.db.credential.create({
          data: { ...fields, sortOrder: await this.nextSort("credential"), createdById: actor.id } as Prisma.CredentialUncheckedCreateInput,
        })
      ).id;
    if (id) {
      const res = await this.prisma.db.credential.updateMany({ where: { id }, data: { ...fields, updatedById: actor.id } });
      if (!res.count) throw AppError.notFound();
    }
    for (const locale of LOCALES) {
      const t = input.translations[locale];
      if (!t) continue;
      await this.prisma.db.credentialTranslation.upsert({
        where: { credentialId_locale: { credentialId, locale } },
        create: { credentialId, locale, ...t, createdById: actor.id } as Prisma.CredentialTranslationUncheckedCreateInput,
        update: { ...t, updatedById: actor.id },
      });
    }
    return { id: credentialId };
  }

  // ───────────── Clinic information ─────────────

  async updateSetting(key: SiteSettingKey, raw: unknown, actor: AuthUser) {
    const schema = SITE_SETTING_SCHEMAS[key];
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      throw AppError.validation(
        parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message.startsWith("validation.") ? i.message : "validation.invalid" })),
      );
    }
    await this.prisma.db.siteSetting.upsert({
      where: { clinicId_key: { clinicId: actor.clinicId, key } },
      create: { key, value: parsed.data as Json, createdById: actor.id } as Prisma.SiteSettingUncheckedCreateInput,
      update: { value: parsed.data as Json, updatedById: actor.id },
    });
    return parsed.data;
  }

  /** Where a media asset is used in the draft website (for safe deletion). */
  async mediaUsage(mediaId: string): Promise<string[]> {
    const doc = await this.documents.load("draft");
    const used: string[] = [];
    for (const p of doc.pages) {
      for (const s of p.sections) {
        const media = (s.data.media ?? {}) as Record<string, unknown>;
        if (Object.values(media).includes(mediaId)) used.push(`${p.slug} / ${s.key}`);
      }
      for (const l of LOCALES) if (p.seo[l]?.shareImageId === mediaId) used.push(`${p.slug} / SEO (${l})`);
    }
    for (const s of doc.services) if (s.mediaId === mediaId) used.push(`service / ${s.slug}`);
    const doctors = await this.prisma.db.doctor.findMany({ where: { photoMediaId: mediaId }, select: { nameLatin: true } });
    for (const d of doctors) used.push(`doctor / ${d.nameLatin}`);
    return [...new Set(used)];
  }
}
