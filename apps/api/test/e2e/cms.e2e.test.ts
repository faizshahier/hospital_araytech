/**
 * Website CMS end to end: drafts are invisible until publish, publish makes everything live at once,
 * restore brings an old version back, images are checked and converted, permissions are enforced.
 */
import "reflect-metadata";
import { run } from "./cms-env";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import argon2 from "argon2";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, permissionGroup } from "@arya-hms/shared";
import { createPrismaClient, type PrismaClient } from "@arya-hms/db";
import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/bootstrap";

const PASSWORD = "Test-Password-2026";
let app: NestExpressApplication;
let prisma: PrismaClient;
let clinicId: string;
let admin = "";
let editor = "";
let reception = "";
let pageId: string;
let heroId: string;

const http = () => request(app.getHttpServer());

async function login(email: string) {
  const res = await http().post("/api/v1/auth/login").send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return ((res.headers["set-cookie"] as unknown as string[]) ?? []).map((c) => c.split(";")[0]).join("; ");
}

const publicSite = async (locale = "en") => (await http().get(`/api/v1/public/site?locale=${locale}`)).body.data;

beforeAll(async () => {
  prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL });
  const clinic = await prisma.clinic.create({ data: { name: "CMS e2e", slug: process.env.PUBLIC_CLINIC_SLUG! } });
  clinicId = clinic.id;
  await prisma.permission.createMany({ data: ALL_PERMISSIONS.map((key) => ({ key, group: permissionGroup(key) })), skipDuplicates: true });
  const perms = new Map((await prisma.permission.findMany()).map((p) => [p.key, p.id]));
  const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
  const role = async (key: "super_admin" | "receptionist") =>
    prisma.role.create({
      data: { clinicId, key, name: key, permissions: { create: DEFAULT_ROLE_PERMISSIONS[key].map((k) => ({ permissionId: perms.get(k)! })) } },
    });
  const sa = await role("super_admin");
  const rc = await role("receptionist");
  const user = (email: string, roleId: string, extra: string[] = []) =>
    prisma.user.create({
      data: {
        clinicId,
        email,
        fullName: email,
        passwordHash: hash,
        roles: { create: { roleId } },
        permissions: { create: extra.map((k) => ({ permissionId: perms.get(k)! })) },
      },
    });
  await user(`admin-${run}@e2e.test`, sa.id);
  // A receptionist who was given cms.edit individually (can edit, cannot publish).
  await user(`editor-${run}@e2e.test`, rc.id, [PERMISSIONS.CMS_EDIT]);
  await user(`desk-${run}@e2e.test`, rc.id);

  // Live content imported earlier (no CMS publish yet).
  const now = new Date();
  const page = await prisma.page.create({ data: { clinicId, slug: "home", state: "published", publishedAt: now } });
  pageId = page.id;
  const hero = await prisma.pageSection.create({
    data: {
      clinicId,
      pageId,
      key: "hero",
      type: "hero",
      state: "published",
      publishedAt: now,
      translations: { create: { clinicId, locale: "en", content: { title: "Live title" }, published: { title: "Live title" } } },
    },
  });
  heroId = hero.id;

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();

  admin = await login(`admin-${run}@e2e.test`);
  editor = await login(`editor-${run}@e2e.test`);
  reception = await login(`desk-${run}@e2e.test`);
});

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe("draft → publish", () => {
  it("keeps edits invisible until publish, then shows them", async () => {
    const save = await http()
      .patch(`/api/v1/cms/sections/${heroId}`)
      .set("Cookie", editor)
      .send({ translations: { en: { title: "New title" }, fa: { title: "عنوان نو" } } });
    expect(save.status).toBe(200);

    expect((await publicSite()).pages.home.sections[0].content.title).toBe("Live title");
    const preview = await http().get("/api/v1/cms/preview-site?locale=en").set("Cookie", editor);
    expect(preview.body.data.pages.home.sections[0].content.title).toBe("New title");

    const overview = await http().get("/api/v1/cms/overview").set("Cookie", editor);
    expect(overview.body.data.pendingChanges).toBeGreaterThan(0);
    expect(overview.body.data.missingTranslations).toBeGreaterThan(0); // Pashto is missing

    const published = await http().post("/api/v1/cms/publish").set("Cookie", admin).send({ note: "first" });
    expect(published.status).toBe(200);
    expect((await publicSite()).pages.home.sections[0].content.title).toBe("New title");
    expect((await publicSite("fa")).pages.home.sections[0].content.title).toBe("عنوان نو");
    expect((await http().get("/api/v1/cms/overview").set("Cookie", editor)).body.data.pendingChanges).toBe(0);
  });

  it("stages new items and hiding until publish", async () => {
    const created = await http()
      .post("/api/v1/cms/faqs")
      .set("Cookie", editor)
      .send({ translations: { en: { question: "Parking?", answer: "Yes." } } });
    expect(created.status).toBe(201);
    await http().patch(`/api/v1/cms/sections/${heroId}`).set("Cookie", editor).send({ isVisible: false });
    let site = await publicSite();
    expect(site.faqs).toHaveLength(0);
    expect(site.pages.home.sections).toHaveLength(1);

    await http().post("/api/v1/cms/publish").set("Cookie", admin).send({});
    site = await publicSite();
    expect(site.faqs.map((f: { question: string }) => f.question)).toEqual(["Parking?"]);
    expect(site.pages.home.sections).toHaveLength(0);
  });

  it("restores an earlier version in one step", async () => {
    const revisions = (await http().get("/api/v1/cms/revisions").set("Cookie", admin)).body.data;
    const first = revisions.find((r: { note: string }) => r.note === "first");
    const res = await http().post(`/api/v1/cms/revisions/${first.id}/restore`).set("Cookie", admin);
    expect(res.status).toBe(200);
    const site = await publicSite();
    expect(site.faqs).toHaveLength(0);
    expect(site.pages.home.sections[0].content.title).toBe("New title");
    const draft = (await http().get("/api/v1/cms/document").set("Cookie", admin)).body.data;
    expect(draft.faqs).toHaveLength(0);
  });
});

describe("validation and permissions", () => {
  it("validates clinic information and normalizes phones", async () => {
    const ok = await http()
      .patch("/api/v1/cms/settings/contact")
      .set("Cookie", editor)
      .send({ phone: "0787 654 751", whatsapp: "", email: "info@clinic.af" });
    expect(ok.status).toBe(200);
    expect(ok.body.data.phone).toBe("+93787654751");
    const bad = await http().patch("/api/v1/cms/settings/contact").set("Cookie", editor).send({ phone: "12", whatsapp: "", email: "x" });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.map((d: { message: string }) => d.message)).toEqual(
      expect.arrayContaining(["validation.phone_invalid", "validation.email_invalid"]),
    );
  });

  it("rejects duplicate service slugs", async () => {
    const body = { slug: "spine-care", translations: { en: { title: "Spine" } } };
    expect((await http().post("/api/v1/cms/services").set("Cookie", editor).send(body)).status).toBe(201);
    const dup = await http().post("/api/v1/cms/services").set("Cookie", editor).send(body);
    expect(dup.status).toBe(409);
  });

  it("lets cms.edit edit but not publish; others get nothing", async () => {
    expect((await http().post("/api/v1/cms/publish").set("Cookie", editor).send({})).status).toBe(403);
    expect((await http().get("/api/v1/cms/document").set("Cookie", reception)).status).toBe(403);
    expect((await http().get("/api/v1/cms/document")).status).toBe(401);
  });
});

describe("media library", () => {
  it("converts uploads to WebP, strips metadata, crops and serves them publicly", async () => {
    const png = await sharp({ create: { width: 1600, height: 900, channels: 3, background: "#4b2fe0" } })
      .withMetadata({ exif: { IFD0: { Copyright: "secret-gps" } } })
      .png()
      .toBuffer();
    const up = await http()
      .post("/api/v1/cms/media")
      .set("Cookie", editor)
      .attach("file", png, { filename: "photo.png", contentType: "image/png" })
      .field("altText", JSON.stringify({ en: "Clinic entrance", fa: "دروازهٔ کلینیک" }))
      .field("crop", JSON.stringify({ x: 0, y: 0, width: 800, height: 600 }));
    expect(up.status).toBe(201);
    const media = up.body.data;
    expect(media).toMatchObject({ width: 800, height: 600, originalWidth: 1600, originalHeight: 900 });
    expect(media.altText.fa).toBe("دروازهٔ کلینیک");

    const path = new URL(media.url).pathname;
    const file = await http().get(path).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(file.status).toBe(200);
    expect(file.headers["content-type"]).toBe("image/webp");
    const meta = await sharp(file.body as Buffer).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();

    // Re-crop makes a new versioned file name
    const recrop = await http().patch(`/api/v1/cms/media/${media.id}`).set("Cookie", editor).send({ crop: { x: 100, y: 100, width: 400, height: 400 } });
    expect(recrop.body.data.width).toBe(400);
    expect(recrop.body.data.url).not.toBe(media.url);

    // In use → cannot delete
    await http().patch(`/api/v1/cms/sections/${heroId}`).set("Cookie", editor).send({ data: { media: { photo: media.id } } });
    expect((await http().delete(`/api/v1/cms/media/${media.id}`).set("Cookie", editor)).status).toBe(409);
  });

  it("refuses files that are not images, whatever their name says", async () => {
    const res = await http()
      .post("/api/v1/cms/media")
      .set("Cookie", editor)
      .attach("file", Buffer.from("<script>alert(1)</script>".repeat(10)), { filename: "photo.png", contentType: "image/png" });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ path: "file", message: "validation.file_type" }]);
  });

  it("does not serve unknown or private files", async () => {
    const res = await http().get(`/api/v1/public/media/public/${clinicId}/00000000-0000-0000-0000-000000000000/v1.webp`);
    expect(res.status).toBe(404);
    expect((await http().get("/api/v1/public/media/../../etc/passwd")).status).toBe(404);
  });
});
