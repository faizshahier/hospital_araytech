/**
 * Imports the current website content from legacy/ (the old Vite + React site) into the CMS tables,
 * in all three languages. Photos are not part of the seed: `pnpm photos:load` adds the stock photos in
 * scripts/site-photos/ through the CMS API (replace them with real clinic photos before going live).
 * Content is imported as published, because it is what the live site shows today.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { Locale } from "@arya-hms/shared";
import { LOCALES } from "@arya-hms/shared";
import type { Prisma, PrismaClient } from "../../src/generated/prisma/client";

/* eslint-disable @typescript-eslint/no-explicit-any -- the legacy translation files are untyped JS objects */
type LegacyStrings = Record<string, any>;

export interface LegacyContent {
  strings: Record<Locale, LegacyStrings>;
  contact: { phone: string; whatsapp: string; facebook: string };
  qualificationCodes: string[];
  membershipCodes: string[];
}

const LEGACY_DIR = path.resolve(__dirname, "../../../../legacy/src");

async function importDefault(file: string): Promise<LegacyStrings> {
  // The legacy files are ES modules (legacy/package.json has "type": "module").
  const mod = (await import(pathToFileURL(file).href)) as { default: LegacyStrings };
  return mod.default;
}

/** data.js imports react-icons, so it is read as text and only the plain values are extracted. */
function extractString(source: string, key: string): string {
  const m = source.match(new RegExp(`${key}:\\s*"([^"]*)"`));
  return m?.[1] ?? "";
}

function extractArray(source: string, name: string): string[] {
  const m = source.match(new RegExp(`export const ${name}\\s*=\\s*\\[([^\\]]*)\\]`));
  if (!m?.[1]) return [];
  return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]!);
}

export async function loadLegacyContent(): Promise<LegacyContent> {
  const strings = {} as Record<Locale, LegacyStrings>;
  for (const locale of LOCALES) strings[locale] = await importDefault(path.join(LEGACY_DIR, "i18n", `${locale}.js`));
  const data = await readFile(path.join(LEGACY_DIR, "data.js"), "utf8");
  return {
    strings,
    contact: {
      phone: extractString(data, "phone"),
      whatsapp: extractString(data, "whatsapp"),
      facebook: extractString(data, "facebook"),
    },
    qualificationCodes: extractArray(data, "qualificationCodes"),
    membershipCodes: extractArray(data, "membershipCodes"),
  };
}

const SERVICE_SLUGS = ["brain-disorders", "complex-neurotrauma", "spinal-interventions", "modern-surgical-technology"];
// Same order as serviceIcons in legacy/src/data.js
const SERVICE_ICONS = ["brain", "user-injured", "bone", "microchip"];
const REASON_ICONS = ["user-doctor", "microchip", "heart-pulse"];

interface SectionDef {
  key: string;
  type: string;
  visible?: boolean;
  data?: Prisma.InputJsonValue;
  content: (s: LegacyStrings) => Prisma.InputJsonValue;
}

interface PageDef {
  slug: string;
  sortOrder: number;
  seo?: (s: LegacyStrings) => { title: string; description: string };
  sections: SectionDef[];
}

const omit = (obj: LegacyStrings, ...keys: string[]) =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));

const PAGES: PageDef[] = [
  {
    // Site-wide blocks (not a routable page).
    slug: "_global",
    sortOrder: 0,
    sections: [
      { key: "doctor", type: "doctor_profile", content: (s) => s.doctor },
      { key: "badge", type: "text", content: (s) => ({ text: s.badge }) },
      { key: "footer", type: "footer", content: (s) => s.footer },
      { key: "not_found", type: "not_found", content: (s) => s.notFound },
    ],
  },
  {
    slug: "home",
    sortOrder: 1,
    seo: (s) => ({ title: s.titles["/"], description: s.brain.text }),
    sections: [
      { key: "hero", type: "hero", content: (s) => s.hero },
      { key: "about_intro", type: "about_intro", data: { variant: "short" }, content: (s) => s.about },
      // "why.member" (the stray AANS line under the heading) is dropped — master prompt D1 clean-up.
      { key: "why_us", type: "why_us", data: { icons: REASON_ICONS }, content: (s) => omit(s.why, "member") },
      { key: "brain", type: "brain", content: (s) => s.brain },
      { key: "services_list", type: "services_list", content: (s) => omit(s.services, "items") },
      { key: "booking", type: "booking", content: (s) => s.booking },
      // No real testimonials yet: hidden until the clinic adds some.
      { key: "testimonials", type: "testimonials", visible: false, content: (s) => s.testimonials },
    ],
  },
  {
    slug: "about",
    sortOrder: 2,
    seo: (s) => ({ title: s.titles["/about"], description: s.about.bio[0] }),
    // The old About page repeated the "Why choose us" block from Home; it is intentionally not imported here.
    sections: [
      { key: "about_intro", type: "about_intro", data: { variant: "full" }, content: (s) => s.about },
      {
        key: "credentials",
        type: "credentials",
        content: (s) => omit(s.credentials, "qualificationItems", "membershipItems"),
      },
    ],
  },
  {
    slug: "services",
    sortOrder: 3,
    seo: (s) => ({ title: s.titles["/services"], description: s.services.title }),
    sections: [{ key: "services_list", type: "services_list", content: (s) => omit(s.services, "items") }],
  },
  {
    slug: "contact",
    sortOrder: 4,
    seo: (s) => ({ title: s.titles["/contact"], description: s.booking.note }),
    sections: [
      { key: "booking", type: "booking", content: (s) => s.booking },
      { key: "contact_info", type: "contact_info", content: (s) => s.contact },
    ],
  },
];

export async function seedLegacyContent(prisma: PrismaClient, clinicId: string, legacy: LegacyContent) {
  const now = new Date();
  const published = { state: "published" as const, publishedAt: now };

  for (const pageDef of PAGES) {
    const page = await prisma.page.create({
      data: { clinicId, slug: pageDef.slug, sortOrder: pageDef.sortOrder, ...published },
    });
    for (const [i, def] of pageDef.sections.entries()) {
      await prisma.pageSection.create({
        data: {
          clinicId,
          pageId: page.id,
          key: def.key,
          type: def.type,
          sortOrder: i,
          isVisible: def.visible ?? true,
          data: def.data ?? {},
          ...published,
          translations: {
            create: LOCALES.map((locale) => {
              const content = def.content(legacy.strings[locale]);
              return { clinicId, locale, content, published: content };
            }),
          },
        },
      });
    }
    if (pageDef.seo) {
      for (const locale of LOCALES) {
        const seo = pageDef.seo(legacy.strings[locale]);
        await prisma.seoMetadata.create({
          data: { clinicId, pageId: page.id, locale, ...seo, published: seo },
        });
      }
    }
  }

  // Public services (one detail page each in Phase 2: /[locale]/services/[slug])
  for (const [i, slug] of SERVICE_SLUGS.entries()) {
    await prisma.servicePublic.create({
      data: {
        clinicId,
        slug,
        icon: SERVICE_ICONS[i],
        sortOrder: i,
        ...published,
        translations: {
          create: LOCALES.map((locale) => {
            const item = legacy.strings[locale].services.items[i] as { title: string; text: string };
            const fields = { title: item.title, summary: item.text, body: null };
            return { clinicId, locale, ...fields, published: fields };
          }),
        },
      },
    });
  }

  // Credentials: codes stay Latin; titles are translated.
  const credentialSets: { kind: "qualification" | "membership"; codes: string[]; itemsKey: string }[] = [
    { kind: "qualification", codes: legacy.qualificationCodes, itemsKey: "qualificationItems" },
    { kind: "membership", codes: legacy.membershipCodes, itemsKey: "membershipItems" },
  ];
  for (const set of credentialSets) {
    for (const [i, code] of set.codes.entries()) {
      await prisma.credential.create({
        data: {
          clinicId,
          kind: set.kind,
          code,
          sortOrder: i,
          ...published,
          translations: {
            create: LOCALES.map((locale) => {
              const title = String(legacy.strings[locale].credentials[set.itemsKey][i] ?? code);
              return { clinicId, locale, title, published: { title } };
            }),
          },
        },
      });
    }
  }

  // Site settings: contact, address, opening hours, map, social links.
  const toE164 = (digits: string) => (digits ? `+${digits.replace(/\D/g, "")}` : "");
  const byLocale = <T>(fn: (s: LegacyStrings) => T) =>
    Object.fromEntries(LOCALES.map((l) => [l, fn(legacy.strings[l])])) as Record<Locale, T>;
  const settings: Record<string, Prisma.InputJsonValue> = {
    contact: {
      phone: toE164(legacy.contact.phone),
      whatsapp: toE164(legacy.contact.whatsapp),
      email: "",
    },
    address: Object.fromEntries(
      LOCALES.map((l) => [l, `${legacy.strings[l].doctor.hospital}${l === "en" ? ", " : "، "}${legacy.strings[l].doctor.city}`]),
    ),
    // Real opening hours are not in the legacy site ("Call to confirm available times") — to be filled in the CMS.
    opening_hours: { days: [], note: byLocale((s) => s.contact.hoursText) },
    // Map location to be set in the CMS.
    map: { lat: null, lng: null, zoom: 16, directionsUrl: "" },
    social: { facebook: legacy.contact.facebook, instagram: "", youtube: "" },
  };
  for (const [key, value] of Object.entries(settings)) {
    await prisma.siteSetting.create({ data: { clinicId, key, value, ...published, published: value } });
  }
}
