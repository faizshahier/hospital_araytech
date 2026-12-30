#!/usr/bin/env node
/**
 * Loads the website photos in scripts/site-photos/ into the CMS media library (with alt text in Dari, Pashto
 * and English), places them in the page sections and service pages, and publishes the website.
 * Uses the normal CMS API, so images are resized, stripped of metadata and stored like any upload.
 * Safe to run again: photos already in the library (same English alt text) are reused, not uploaded twice.
 *
 *   pnpm photos:load                       # local dev: API on http://localhost:4200, admin@arya-hms.local
 *   API_URL=… ADMIN_EMAIL=… ADMIN_PASSWORD=… pnpm photos:load
 *
 * These are free Unsplash stock photos (see site-photos/CREDITS.md), not photos of the clinic's own staff.
 * Replace them with real photos in Admin → Website → Media before going live.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile(path.resolve(here, "../.env"));
} catch {
  /* env from the shell */
}

const API = (process.env.API_URL ?? "http://localhost:4200").replace(/\/$/, "") + "/api/v1";
const EMAIL = process.env.ADMIN_EMAIL ?? "admin@arya-hms.local";
const PASSWORD = process.env.ADMIN_PASSWORD ?? process.env.SEED_USER_PASSWORD;
if (!PASSWORD) throw new Error("Set ADMIN_PASSWORD (or SEED_USER_PASSWORD in .env).");

const PHOTOS = {
  hero: {
    file: "hero.jpg",
    alt: {
      en: "Surgeon in an operating room guiding a spinal endoscopy with X-ray imaging",
      fa: "جراح در اتاق عملیات هنگام اندوسکوپی ستون فقرات با تصویربرداری اشعهٔ ایکس",
      ps: "جراح د عملیاتو په خونه کې د اکسرې د انځورونو په مرسته د ملا د تیر اندوسکوپي کوي",
    },
  },
  about: {
    file: "about.jpg",
    alt: {
      en: "Doctor reviewing brain MRI images on a tablet",
      fa: "داکتر در حال بررسی تصاویر MRI مغز روی تبلت",
      ps: "ډاکټر په ټابلیټ کې د دماغ د MRI انځورونه ګوري",
    },
  },
  clinic: {
    file: "clinic.jpg",
    alt: {
      en: "Two doctors studying a sheet of brain MRI scans by a window",
      fa: "دو داکتر در کنار پنجره ورق تصاویر MRI مغز را بررسی می‌کنند",
      ps: "دوه ډاکټران د کړکۍ تر څنګ د دماغ د MRI انځورونه ګوري",
    },
  },
  booking: {
    file: "booking.jpg",
    alt: {
      en: "Doctor explaining brain scan results to a patient",
      fa: "داکتر نتایج اسکن مغز را برای بیمار توضیح می‌دهد",
      ps: "ډاکټر ناروغ ته د دماغ د سکن پایلې تشریح کوي",
    },
  },
  surgery: {
    file: "surgery.jpg",
    alt: {
      en: "Surgeon's gloved hands holding surgical instruments during an operation",
      fa: "دستان دستکش‌پوش جراح با ابزار جراحی در جریان عملیات",
      ps: "د جراح دستکش لرونکي لاسونه د عملیات پر مهال د جراحۍ له وسایلو سره",
    },
  },
};

/** Section photo slots: "<page>/<section key>" → { slot: photo }. */
const SECTION_PHOTOS = {
  "home/hero": { photo: "hero", secondary: "clinic" },
  "home/about_intro": { photo: "about" },
  "home/why_us": { photo: "surgery" },
  "home/services_list": { photo: "hero" },
  "home/booking": { photo: "booking" },
  "about/about_intro": { photo: "clinic" },
  "services/services_list": { photo: "hero" },
  "contact/booking": { photo: "booking" },
};

/** Service detail pages (and the picture shown when a service is picked in the list). */
const SERVICE_PHOTOS = {
  "brain-disorders": "about",
  "complex-neurotrauma": "clinic",
  "spinal-interventions": "hero",
  "modern-surgical-technology": "surgery",
};

let cookie = "";

async function call(method, route, body) {
  const isForm = body instanceof FormData;
  const res = await fetch(`${API}${route}`, {
    method,
    headers: { cookie, ...(body && !isForm ? { "content-type": "application/json" } : {}) },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const set = res.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    throw new Error(`${method} ${route} → ${res.status} ${JSON.stringify(json.error ?? json).slice(0, 300)}`);
  }
  return json.data;
}

await call("POST", "/auth/login", { email: EMAIL, password: PASSWORD });
console.log(`Signed in to ${API} as ${EMAIL}`);

// 1. Upload (or reuse) each photo.
const library = await call("GET", "/cms/media");
const ids = {};
for (const [name, p] of Object.entries(PHOTOS)) {
  const existing = library.find((m) => m.altText?.en === p.alt.en);
  if (existing) {
    ids[name] = existing.id;
    console.log(`  ${name}: already in the library`);
    continue;
  }
  const form = new FormData();
  form.append("file", new Blob([await readFile(path.join(here, "site-photos", p.file))], { type: "image/jpeg" }), p.file);
  form.append("altText", JSON.stringify(p.alt));
  const media = await call("POST", "/cms/media", form);
  ids[name] = media.id;
  console.log(`  ${name}: uploaded (${media.width}×${media.height})`);
}

// 2. Place them in the draft website.
const doc = await call("GET", "/cms/document");
let placed = 0;
for (const page of doc.pages) {
  for (const s of page.sections) {
    const slots = SECTION_PHOTOS[`${page.slug}/${s.key}`];
    if (!slots) continue;
    const media = { ...(s.data.media ?? {}) };
    for (const [slot, name] of Object.entries(slots)) media[slot] = ids[name];
    await call("PATCH", `/cms/sections/${s.id}`, { data: { ...s.data, media } });
    placed += 1;
  }
}
for (const s of doc.services) {
  const name = SERVICE_PHOTOS[s.slug];
  if (!name) continue;
  await call("PATCH", `/cms/services/${s.id}`, {
    slug: s.slug,
    icon: s.icon,
    mediaId: ids[name],
    isVisible: s.isVisible,
    translations: s.translations,
  });
  placed += 1;
}
console.log(`Placed photos in ${placed} sections and services.`);

// 3. Publish.
await call("POST", "/cms/publish", { note: "Website photos" });
console.log("Published. The website now shows the photos.");
