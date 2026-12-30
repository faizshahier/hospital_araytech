import "server-only";
import { cookies, draftMode } from "next/headers";
import { connection } from "next/server";
import { cache } from "react";
import type { Locale, PublicDoctor, PublicPage, PublicSection, PublicSite } from "@arya-hms/shared";

const API_URL = process.env.API_URL ?? "http://localhost:4200";

/** Cache tag for all website content; the CMS publish step calls /api/revalidate with it. */
export const SITE_TAG = "site";

/**
 * Published website content for one language, from the API.
 * Pages render on the server (full text in the HTML); the API response is kept in Next's data cache
 * and refreshed when the CMS publishes (tag "site") or at the latest after 5 minutes.
 */
export const getSite = cache(async (locale: Locale): Promise<PublicSite> => {
  // Render on request instead of at build time, so building never depends on a running API.
  await connection();
  if (await isPreview()) {
    // Preview: the editor's unpublished drafts, fetched with their own session (never cached).
    const draft = await fetch(`${API_URL}/api/v1/cms/preview-site?locale=${locale}`, {
      headers: { cookie: (await cookies()).toString(), "Accept-Language": locale },
      cache: "no-store",
    });
    if (draft.ok) return ((await draft.json()) as { data: PublicSite }).data;
    // Session expired: fall back to the published site (the preview banner stays visible).
  }
  const res = await fetch(`${API_URL}/api/v1/public/site?locale=${locale}`, {
    next: { tags: [SITE_TAG, `${SITE_TAG}:${locale}`], revalidate: 300 },
    headers: { "Accept-Language": locale },
  });
  if (!res.ok) throw new Error(`Website content could not be loaded (${res.status})`);
  const body = (await res.json()) as { success: boolean; data: PublicSite };
  return body.data;
});

/**
 * Doctors shown on the website (photo, title, specialties, working days, services; never phone or address).
 * Cached like the rest of the site and refreshed when a doctor or service changes (tag "site").
 */
export const getDoctors = cache(async (locale: Locale): Promise<PublicDoctor[]> => {
  await connection();
  const res = await fetch(`${API_URL}/api/v1/public/doctors?locale=${locale}`, {
    next: { tags: [SITE_TAG, `${SITE_TAG}:${locale}`], revalidate: 300 },
    headers: { "Accept-Language": locale },
  });
  // The rest of the page still renders if the doctor list cannot be loaded.
  if (!res.ok) return [];
  return ((await res.json()) as { data: PublicDoctor[] }).data;
});

/** One doctor's public profile, or null when it is not shown on the website. */
export const getDoctor = cache(async (locale: Locale, slug: string): Promise<PublicDoctor | null> => {
  await connection();
  const res = await fetch(`${API_URL}/api/v1/public/doctors/${encodeURIComponent(slug)}?locale=${locale}`, {
    next: { tags: [SITE_TAG, `${SITE_TAG}:${locale}`], revalidate: 300 },
    headers: { "Accept-Language": locale },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Doctor profile could not be loaded (${res.status})`);
  return ((await res.json()) as { data: PublicDoctor }).data;
});

/** True while a CMS editor is previewing unpublished changes. */
export async function isPreview(): Promise<boolean> {
  return (await draftMode()).isEnabled;
}

export function getSection(page: PublicPage | undefined, key: string): PublicSection | undefined {
  return page?.sections.find((s) => s.key === key);
}

/* eslint-disable @typescript-eslint/no-explicit-any -- section content is free-form JSON edited in the CMS */
/** Section content as a loosely typed object (shapes are documented next to each section component). */
export type Content = Record<string, any>;

export function siteUrl(): string {
  return (process.env.SITE_URL ?? process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3200").replace(/\/$/, "");
}

/** Digits of a phone number for wa.me / tel: links ("+93 78…" -> "9378…"). */
export function phoneDigits(phone: string): string {
  return phone.replace(/\D/g, "");
}
