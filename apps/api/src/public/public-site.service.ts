import { Inject, Injectable, Logger } from "@nestjs/common";
import type Redis from "ioredis";
import { ClsService } from "nestjs-cls";
import type { CmsDocument, Locale, PublicSite } from "@arya-hms/shared";
import { AppError } from "../common/app-error";
import { env } from "../config/env";
import type { AppClsStore } from "../context/cls";
import { CmsDocumentService } from "../cms/cms-document.service";
import { PrismaService } from "../prisma/prisma.service";
import { REDIS } from "../redis/redis.module";

/** ContentRevision.entityType of a whole-site publish. */
export const SITE_REVISION = "site";

/**
 * What the public website shows: the document of the latest CMS publish (a revision), rendered per language.
 * Before the first publish it falls back to the per-row published snapshots (e.g. the imported legacy content).
 * Cached in Redis; a publish clears the cache.
 */
@Injectable()
export class PublicSiteService {
  private readonly logger = new Logger(PublicSiteService.name);
  private clinicIdCache: string | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService<AppClsStore>,
    private readonly documents: CmsDocumentService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** The website's clinic; also sets it as the request's clinic so scoped queries work. */
  async enterPublicClinic(): Promise<string> {
    if (!this.clinicIdCache) {
      const clinic = await this.prisma.base.clinic.findUnique({
        where: { slug: env.PUBLIC_CLINIC_SLUG },
        select: { id: true, isActive: true },
      });
      if (!clinic?.isActive) throw AppError.notFound({ clinic: env.PUBLIC_CLINIC_SLUG });
      this.clinicIdCache = clinic.id;
    }
    this.cls.set("clinicId", this.clinicIdCache);
    return this.clinicIdCache;
  }

  private cacheKey(clinicId: string, locale: Locale) {
    return `public:site:${clinicId}:${locale}`;
  }

  async invalidate(clinicId: string): Promise<void> {
    try {
      const keys = await this.redis.keys(`public:site:${clinicId}:*`);
      if (keys.length) await this.redis.del(...keys);
    } catch {
      /* cache is optional; entries also expire */
    }
  }

  /**
   * Clear the API cache and ask the web app to re-render (after a CMS publish or a doctor/service change).
   * Failure is only logged: pages still refresh within 5 minutes.
   */
  async refreshWebsite(clinicId: string): Promise<void> {
    await this.invalidate(clinicId);
    try {
      const res = await fetch(`${env.WEB_INTERNAL_URL.replace(/\/$/, "")}/api/revalidate`, {
        method: "POST",
        headers: { "x-revalidate-secret": env.REVALIDATE_SECRET },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) this.logger.warn(`Website refresh returned ${res.status}`);
    } catch (err) {
      this.logger.warn(`Website refresh failed: ${(err as Error).message}`);
    }
  }

  /** The published document and when it was published (current request's clinic). */
  async publishedDocument(): Promise<{ doc: CmsDocument; at: Date | null }> {
    const latest = await this.prisma.db.contentRevision.findFirst({
      where: { entityType: SITE_REVISION },
      orderBy: { createdAt: "desc" },
      select: { snapshot: true, createdAt: true },
    });
    if (latest) {
      const snapshot = latest.snapshot as unknown as { document: CmsDocument };
      return { doc: snapshot.document, at: latest.createdAt };
    }
    const doc = await this.documents.load("published");
    const stamps = await this.prisma.db.page.aggregate({ _max: { publishedAt: true } });
    return { doc, at: stamps._max.publishedAt ?? null };
  }

  async getSite(locale: Locale): Promise<PublicSite> {
    const clinicId = await this.enterPublicClinic();
    const key = this.cacheKey(clinicId, locale);
    try {
      const cached = await this.redis.get(key);
      if (cached) return JSON.parse(cached) as PublicSite;
    } catch {
      /* cache is optional */
    }
    const { doc, at } = await this.publishedDocument();
    const site = await this.documents.render(doc, locale, at);
    try {
      await this.redis.set(key, JSON.stringify(site), "EX", env.PUBLIC_CACHE_SECONDS);
    } catch {
      /* cache is optional */
    }
    return site;
  }
}
