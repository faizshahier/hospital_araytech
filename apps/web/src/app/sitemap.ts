import type { MetadataRoute } from "next";
import { LOCALES } from "@arya-hms/shared";
import { getDoctors, getSite } from "@/lib/site";
import { languageAlternates, localeUrl } from "@/lib/seo";

/** Every public page in every language, with hreflang alternates. Admin pages are never listed. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [site, doctors] = await Promise.all([getSite("fa"), getDoctors("fa")]);
  const lastModified = site.updatedAt;
  const paths = ["/", "/about", "/services", "/contact", ...site.services.map((s) => `/services/${s.slug}`), "/doctors", ...doctors.map((d) => `/doctors/${d.slug}`)];
  return paths.flatMap((path) =>
    LOCALES.map((locale) => ({
      url: localeUrl(locale, path),
      lastModified,
      changeFrequency: "monthly" as const,
      priority: path === "/" ? 1 : path.startsWith("/services/") || path.startsWith("/doctors/") ? 0.6 : 0.8,
      alternates: { languages: languageAlternates(path) },
    })),
  );
}
