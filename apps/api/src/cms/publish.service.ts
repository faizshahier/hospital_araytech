import { Injectable } from "@nestjs/common";
import { LOCALES, type CmsDocument, type CmsRevisionSummary } from "@arya-hms/shared";
import type { Prisma } from "@arya-hms/db";
import { AppError } from "../common/app-error";
import { ActivityService } from "../audit/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { PublicSiteService, SITE_REVISION } from "../public/public-site.service";
import { CmsDocumentService } from "./cms-document.service";

type Json = Prisma.InputJsonValue;

/**
 * Publish = the whole draft website goes live at once:
 *   1. every row's `published` snapshot is set from its draft and its state becomes "published";
 *   2. the full draft document is stored as a revision (history + one-click restore);
 *   3. the API cache is cleared and the web app is asked to refresh (seconds, not minutes).
 */
@Injectable()
export class PublishService {

  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: CmsDocumentService,
    private readonly site: PublicSiteService,
    private readonly activity: ActivityService,
  ) {}

  async publish(actor: AuthUser, note?: string): Promise<CmsRevisionSummary> {
    const doc = await this.documents.load("draft");
    const c = actor.clinicId;
    const base = this.prisma.base;
    const [, , , , , , , , , , , revision] = await base.$transaction([
      base.$executeRaw`UPDATE section_translations SET published = content, updated_at = now() WHERE clinic_id = ${c}::uuid`,
      base.$executeRaw`UPDATE page_sections SET state = 'published', published_at = now() WHERE clinic_id = ${c}::uuid AND deleted_at IS NULL`,
      base.$executeRaw`UPDATE pages SET state = 'published', published_at = now() WHERE clinic_id = ${c}::uuid AND deleted_at IS NULL`,
      base.$executeRaw`UPDATE seo_metadata SET published = jsonb_build_object('title', title, 'description', coalesce(description, ''), 'shareImageId', share_image_id) WHERE clinic_id = ${c}::uuid`,
      base.$executeRaw`UPDATE services_public SET state = 'published', published_at = now() WHERE clinic_id = ${c}::uuid AND deleted_at IS NULL`,
      base.$executeRaw`UPDATE service_translations SET published = jsonb_build_object('title', title, 'summary', coalesce(summary, ''), 'body', coalesce(body, '')) WHERE clinic_id = ${c}::uuid`,
      base.$executeRaw`UPDATE faqs SET state = 'published', published_at = now() WHERE clinic_id = ${c}::uuid AND deleted_at IS NULL`,
      base.$executeRaw`UPDATE faq_translations SET published = jsonb_build_object('question', question, 'answer', answer) WHERE clinic_id = ${c}::uuid`,
      base.$executeRaw`UPDATE credentials SET state = 'published', published_at = now() WHERE clinic_id = ${c}::uuid AND deleted_at IS NULL`,
      base.$executeRaw`UPDATE credential_translations SET published = jsonb_build_object('title', title) WHERE clinic_id = ${c}::uuid`,
      base.$executeRaw`UPDATE site_settings SET published = value, state = 'published', published_at = now() WHERE clinic_id = ${c}::uuid`,
      base.contentRevision.create({
        data: {
          clinicId: c,
          entityType: SITE_REVISION,
          entityId: c,
          snapshot: { document: doc } as unknown as Json,
          note: note?.trim() || null,
          createdById: actor.id,
        },
      }),
    ]);

    await this.afterPublish(c);
    await this.activity.log({ clinicId: c, actorId: actor.id, action: "cms.published", entityType: "content_revision", entityId: revision.id });
    return { id: revision.id, note: revision.note, createdAt: revision.createdAt.toISOString(), createdBy: actor.fullName, isCurrent: true };
  }

  private async afterPublish(clinicId: string) {
    await this.site.refreshWebsite(clinicId);
  }

  async revisions(): Promise<CmsRevisionSummary[]> {
    const rows = await this.prisma.db.contentRevision.findMany({
      where: { entityType: SITE_REVISION },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, note: true, createdAt: true, createdById: true },
    });
    const authorIds = [...new Set(rows.map((r) => r.createdById).filter((x): x is string => !!x))];
    const authors = authorIds.length
      ? await this.prisma.base.user.findMany({ where: { id: { in: authorIds } }, select: { id: true, fullName: true } })
      : [];
    const names = new Map(authors.map((a) => [a.id, a.fullName]));
    return rows.map((r, i) => ({
      id: r.id,
      note: r.note,
      createdAt: r.createdAt.toISOString(),
      createdBy: r.createdById ? (names.get(r.createdById) ?? null) : null,
      isCurrent: i === 0,
    }));
  }

  /** One-click restore: put an old revision back into the drafts and publish it as a new revision. */
  async restore(revisionId: string, actor: AuthUser): Promise<CmsRevisionSummary> {
    const revision = await this.prisma.db.contentRevision.findFirst({
      where: { id: revisionId, entityType: SITE_REVISION },
      select: { snapshot: true, createdAt: true },
    });
    if (!revision) throw AppError.notFound();
    const doc = (revision.snapshot as unknown as { document: CmsDocument }).document;
    await this.applyDocument(doc, actor);
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "cms.restored", entityType: "content_revision", entityId: revisionId });
    return this.publish(actor, `↺ ${revision.createdAt.toISOString()}`);
  }

  /** Make the drafts equal to a document: update/undelete what it contains, soft-delete what it does not. */
  private async applyDocument(doc: CmsDocument, actor: AuthUser) {
    const c = actor.clinicId;
    const now = new Date();
    const by = { updatedById: actor.id };
    await this.prisma.base.$transaction(async (tx) => {
      // Sections and SEO (pages themselves are fixed).
      for (const page of doc.pages) {
        const keep = page.sections.map((s) => s.id);
        await tx.pageSection.updateMany({ where: { clinicId: c, pageId: page.id, id: { notIn: keep }, deletedAt: null }, data: { deletedAt: now, ...by } });
        for (const s of page.sections) {
          await tx.pageSection.upsert({
            where: { id: s.id },
            create: { id: s.id, clinicId: c, pageId: page.id, key: s.key, type: s.type, sortOrder: s.sortOrder, isVisible: s.isVisible, data: s.data as Json, createdById: actor.id },
            update: { key: s.key, type: s.type, sortOrder: s.sortOrder, isVisible: s.isVisible, data: s.data as Json, deletedAt: null, ...by },
          });
          for (const l of LOCALES) {
            const content = s.translations[l];
            if (!content) continue;
            await tx.sectionTranslation.upsert({
              where: { sectionId_locale: { sectionId: s.id, locale: l } },
              create: { clinicId: c, sectionId: s.id, locale: l, content: content as Json, createdById: actor.id },
              update: { content: content as Json, ...by },
            });
          }
        }
        for (const l of LOCALES) {
          const seo = page.seo[l];
          if (!seo) continue;
          await tx.seoMetadata.upsert({
            where: { pageId_locale: { pageId: page.id, locale: l } },
            create: { clinicId: c, pageId: page.id, locale: l, ...seo, createdById: actor.id },
            update: { ...seo, ...by },
          });
        }
      }

      // Services, FAQ, credentials: soft-delete extras first so slugs/codes can be reused.
      await tx.servicePublic.updateMany({ where: { clinicId: c, id: { notIn: doc.services.map((s) => s.id) }, deletedAt: null }, data: { deletedAt: now, ...by } });
      for (const s of doc.services) {
        const fields = { slug: s.slug, icon: s.icon, mediaId: s.mediaId, sortOrder: s.sortOrder, isVisible: s.isVisible };
        await tx.servicePublic.upsert({
          where: { id: s.id },
          create: { id: s.id, clinicId: c, ...fields, createdById: actor.id },
          update: { ...fields, deletedAt: null, ...by },
        });
        for (const l of LOCALES) {
          const t = s.translations[l];
          if (!t) continue;
          await tx.serviceTranslation.upsert({
            where: { serviceId_locale: { serviceId: s.id, locale: l } },
            create: { clinicId: c, serviceId: s.id, locale: l, ...t, createdById: actor.id },
            update: { ...t, ...by },
          });
        }
      }
      await tx.faq.updateMany({ where: { clinicId: c, id: { notIn: doc.faqs.map((f) => f.id) }, deletedAt: null }, data: { deletedAt: now, ...by } });
      for (const f of doc.faqs) {
        await tx.faq.upsert({
          where: { id: f.id },
          create: { id: f.id, clinicId: c, sortOrder: f.sortOrder, isVisible: f.isVisible, createdById: actor.id },
          update: { sortOrder: f.sortOrder, isVisible: f.isVisible, deletedAt: null, ...by },
        });
        for (const l of LOCALES) {
          const t = f.translations[l];
          if (!t) continue;
          await tx.faqTranslation.upsert({
            where: { faqId_locale: { faqId: f.id, locale: l } },
            create: { clinicId: c, faqId: f.id, locale: l, ...t, createdById: actor.id },
            update: { ...t, ...by },
          });
        }
      }
      await tx.credential.updateMany({ where: { clinicId: c, id: { notIn: doc.credentials.map((x) => x.id) }, deletedAt: null }, data: { deletedAt: now, ...by } });
      for (const cr of doc.credentials) {
        const fields = { kind: cr.kind, code: cr.code, sortOrder: cr.sortOrder, isVisible: cr.isVisible };
        await tx.credential.upsert({
          where: { id: cr.id },
          create: { id: cr.id, clinicId: c, ...fields, createdById: actor.id },
          update: { ...fields, deletedAt: null, ...by },
        });
        for (const l of LOCALES) {
          const t = cr.translations[l];
          if (!t) continue;
          await tx.credentialTranslation.upsert({
            where: { credentialId_locale: { credentialId: cr.id, locale: l } },
            create: { clinicId: c, credentialId: cr.id, locale: l, ...t, createdById: actor.id },
            update: { ...t, ...by },
          });
        }
      }

      for (const [key, value] of Object.entries(doc.settings)) {
        await tx.siteSetting.upsert({
          where: { clinicId_key: { clinicId: c, key } },
          create: { clinicId: c, key, value: value as Json, createdById: actor.id },
          update: { value: value as Json, ...by },
        });
      }

      // Images the restored version uses come back if they were deleted since.
      const mediaIds = CmsDocumentService.mediaIds(doc);
      if (mediaIds.length) await tx.mediaAsset.updateMany({ where: { clinicId: c, id: { in: mediaIds } }, data: { deletedAt: null } });
    });
  }
}
