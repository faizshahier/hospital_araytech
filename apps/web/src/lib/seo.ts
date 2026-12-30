import type { Metadata } from "next";
import { LOCALES, LOCALE_INFO, type Locale, type PublicMedia, type PublicSite } from "@arya-hms/shared";
import { siteUrl, type Content } from "./site";

const OG_LOCALE: Record<Locale, string> = { fa: "fa_AF", ps: "ps_AF", en: "en_US" };

/** URL of a page in one language: "/" -> https://site/fa, "/about" -> https://site/fa/about */
export function localeUrl(locale: Locale, path: string): string {
  return `${siteUrl()}/${locale}${path === "/" ? "" : path}`;
}

/** hreflang alternates for every language (+ x-default = Dari). */
export function languageAlternates(path: string): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const l of LOCALES) languages[LOCALE_INFO[l].htmlLang] = localeUrl(l, path);
  languages["x-default"] = localeUrl("fa", path);
  return languages;
}

interface PageMetaInput {
  locale: Locale;
  path: string;
  site: PublicSite;
  title: string;
  description: string;
  shareImage?: PublicMedia | null;
}

/** Title, description, canonical URL, hreflang alternates, Open Graph and Twitter tags for one page. */
export function pageMetadata({ locale, path, site, title, description, shareImage }: PageMetaInput): Metadata {
  const url = localeUrl(locale, path);
  const doctor = (site.globals.doctor ?? {}) as Content;
  const image = shareImage
    ? { url: shareImage.url, width: shareImage.width ?? undefined, height: shareImage.height ?? undefined, alt: shareImage.alt }
    : { url: `${siteUrl()}/${locale}/share-image`, width: 1200, height: 630, alt: String(doctor.name ?? title) };
  return {
    title,
    description,
    alternates: { canonical: url, languages: languageAlternates(path) },
    openGraph: {
      type: "website",
      url,
      title,
      description,
      siteName: String(doctor.name ?? ""),
      locale: OG_LOCALE[locale],
      alternateLocale: LOCALES.filter((l) => l !== locale).map((l) => OG_LOCALE[l]),
      images: [image],
    },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** schema.org Physician + MedicalClinic (name, address, phone, opening hours, geo, credentials). */
export function clinicJsonLd(site: PublicSite, locale: Locale) {
  const doctor = (site.globals.doctor ?? {}) as Content;
  const { contact, openingHours, map, address, social } = site.settings;
  const base = siteUrl();
  const postalAddress = {
    "@type": "PostalAddress",
    streetAddress: address,
    addressLocality: "Kabul",
    addressCountry: "AF",
  };
  const geo = map.lat !== null && map.lng !== null ? { "@type": "GeoCoordinates", latitude: map.lat, longitude: map.lng } : undefined;
  const hours = openingHours.days
    .filter((d) => !d.closed && d.open && d.close)
    .map((d) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: `https://schema.org/${DAY_NAMES[d.weekday]}`, opens: d.open, closes: d.close }));
  const sameAs = [social.facebook, social.instagram, social.youtube].filter(Boolean);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "MedicalClinic",
        "@id": `${base}/#clinic`,
        name: doctor.hospital,
        url: localeUrl(locale, "/"),
        telephone: contact.phone || undefined,
        email: contact.email || undefined,
        address: postalAddress,
        geo,
        openingHoursSpecification: hours.length ? hours : undefined,
        medicalSpecialty: "https://schema.org/Neurologic",
        sameAs: sameAs.length ? sameAs : undefined,
      },
      {
        "@type": "Physician",
        "@id": `${base}/#physician`,
        name: doctor.name,
        description: [doctor.title, doctor.specialty].filter(Boolean).join(" · "),
        url: localeUrl(locale, "/about"),
        telephone: contact.phone || undefined,
        address: postalAddress,
        geo,
        openingHoursSpecification: hours.length ? hours : undefined,
        medicalSpecialty: "https://schema.org/Neurologic",
        worksFor: { "@id": `${base}/#clinic` },
        hasCredential: site.credentials.map((c) => ({
          "@type": "EducationalOccupationalCredential",
          name: c.title,
          alternateName: c.code,
          credentialCategory: c.kind === "qualification" ? "degree" : "membership",
        })),
        inLanguage: LOCALE_INFO[locale].htmlLang,
      },
    ],
  };
}

/** JSON for a <script type="application/ld+json"> — "<" is escaped so content can never close the tag. */
export function jsonLdString(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
