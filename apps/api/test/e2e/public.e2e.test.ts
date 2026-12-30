/**
 * Public website endpoints, end to end against the TEST database.
 * Each run creates its own clinic and points PUBLIC_CLINIC_SLUG at it before the app is loaded.
 */
import "reflect-metadata";
import { run } from "./public-env";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, permissionGroup } from "@arya-hms/shared";
import { createPrismaClient, type PrismaClient } from "@arya-hms/db";
import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/bootstrap";


let app: NestExpressApplication;
let prisma: PrismaClient;
let clinicId: string;
let receptionistId: string;

const booking = (body: Record<string, unknown>) =>
  request(app.getHttpServer())
    .post("/api/v1/public/appointment-requests")
    .send({ fullName: "Test Visitor", elapsedMs: 9000, locale: "fa", ...body });

/** A unique, valid Afghan mobile number per call. */
let phoneCounter = 0;
const phone = () => `0700${String(Date.now() % 100_000).padStart(5, "0")}${phoneCounter++ % 10}`;

function futureDate(days: number) {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

beforeAll(async () => {
  prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL });
  const now = new Date();
  const clinic = await prisma.clinic.create({ data: { name: "Public e2e", slug: process.env.PUBLIC_CLINIC_SLUG! } });
  clinicId = clinic.id;

  await prisma.permission.createMany({
    data: ALL_PERMISSIONS.map((key) => ({ key, group: permissionGroup(key) })),
    skipDuplicates: true,
  });
  const permissions = await prisma.permission.findMany();
  const permId = new Map(permissions.map((p) => [p.key, p.id]));
  const role = await prisma.role.create({
    data: {
      clinicId,
      key: "receptionist",
      name: "Receptionist",
      permissions: { create: DEFAULT_ROLE_PERMISSIONS.receptionist.map((k) => ({ permissionId: permId.get(k)! })) },
    },
  });
  receptionistId = (
    await prisma.user.create({
      data: { clinicId, email: `desk-${run}@e2e.test`, fullName: "Desk", passwordHash: "x", roles: { create: { roleId: role.id } } },
    })
  ).id;

  // Published page with one published and one draft section
  const page = await prisma.page.create({ data: { clinicId, slug: "home", state: "published", publishedAt: now } });
  await prisma.pageSection.create({
    data: {
      clinicId,
      pageId: page.id,
      key: "hero",
      type: "hero",
      state: "published",
      publishedAt: now,
      translations: {
        create: [
          { clinicId, locale: "en", content: { title: "Draft title" }, published: { title: "Published title" } },
          { clinicId, locale: "fa", content: { title: "پیش‌نویس" }, published: { title: "منتشرشده" } },
        ],
      },
    },
  });
  await prisma.pageSection.create({
    data: {
      clinicId,
      pageId: page.id,
      key: "secret",
      type: "text",
      sortOrder: 1,
      state: "draft",
      translations: { create: { clinicId, locale: "en", content: { title: "Not yet" } } },
    },
  });
  await prisma.seoMetadata.create({
    data: { clinicId, pageId: page.id, locale: "en", title: "Draft SEO", published: { title: "SEO title", description: "SEO text" } },
  });
  await prisma.faq.create({
    data: {
      clinicId,
      state: "published",
      publishedAt: now,
      translations: { create: { clinicId, locale: "en", question: "Q?", answer: "A.", published: { question: "Q?", answer: "A." } } },
    },
  });
  await prisma.faq.create({
    data: { clinicId, state: "draft", translations: { create: { clinicId, locale: "en", question: "Draft?", answer: "No." } } },
  });
  await prisma.servicePublic.create({
    data: {
      clinicId,
      slug: "spine",
      state: "published",
      publishedAt: now,
      translations: {
        create: { clinicId, locale: "en", title: "Spine", published: { title: "Spine care", summary: "Short", body: null } },
      },
    },
  });

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();
});

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe("GET /public/site", () => {
  it("returns only published content, without signing in", async () => {
    const res = await request(app.getHttpServer()).get("/api/v1/public/site?locale=en");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toContain("public");
    const site = res.body.data;
    expect(site.pages.home.sections.map((s: { key: string }) => s.key)).toEqual(["hero"]);
    expect(site.pages.home.sections[0].content).toEqual({ title: "Published title" });
    expect(site.pages.home.seo).toMatchObject({ title: "SEO title", description: "SEO text" });
    expect(site.faqs.map((f: { question: string }) => f.question)).toEqual(["Q?"]);
    expect(site.services).toEqual([expect.objectContaining({ slug: "spine", title: "Spine care", summary: "Short" })]);
  });

  it("serves each language separately", async () => {
    const res = await request(app.getHttpServer()).get("/api/v1/public/site?locale=fa");
    expect(res.body.data.pages.home.sections[0].content).toEqual({ title: "منتشرشده" });
  });

  it("rejects unknown languages", async () => {
    const res = await request(app.getHttpServer()).get("/api/v1/public/site?locale=de");
    expect(res.status).toBe(400);
  });
});

describe("POST /public/appointment-requests", () => {
  it("creates a pending request with a number and notifies reception", async () => {
    const res = await booking({ phone: "۰۷۸۷ ۶۵۴ ۷۵۱", preferredDate: futureDate(3), preferredTime: "۱۰:۳۰", notes: "Back pain" });
    expect(res.status).toBe(201);
    expect(res.body.data.requestNo).toMatch(/^WR\d{4}\d{4}$/);
    const stored = await prisma.appointmentRequest.findFirst({ where: { clinicId, requestNo: res.body.data.requestNo } });
    expect(stored).toMatchObject({ phone: "+93787654751", preferredTime: "10:30", status: "pending", locale: "fa" });
    expect(stored?.sourceIpHash).not.toContain("."); // raw IP never stored
    const notes = await prisma.notification.findMany({ where: { userId: receptionistId, type: "appointment_request.created" } });
    expect(notes).toHaveLength(1);
    expect(notes[0]!.params).toEqual({ requestNo: res.body.data.requestNo });
  });

  it("returns the same number when the same phone submits twice", async () => {
    const p = phone();
    const first = await booking({ phone: p });
    const second = await booking({ phone: p });
    expect(second.body.data.requestNo).toBe(first.body.data.requestNo);
  });

  it("rejects past dates and invalid phones with translation keys", async () => {
    const past = await booking({ phone: phone(), preferredDate: "2020-01-01" });
    expect(past.status).toBe(400);
    expect(past.body.error.details).toEqual([{ path: "preferredDate", message: "validation.date_in_past" }]);
    const badPhone = await booking({ phone: "12" });
    expect(badPhone.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: "phone", message: "validation.phone_invalid" })]),
    );
  });

  it("stops forms submitted faster than a person can type", async () => {
    const res = await booking({ phone: phone(), elapsedMs: 300 });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: "TOO_FAST", message: "errors.too_fast" });
  });

  it("silently drops honeypot submissions", async () => {
    const p = phone();
    const res = await booking({ phone: p, company: "Spam Ltd" });
    expect(res.status).toBe(201);
    expect(res.body.data.requestNo).toBeNull();
    expect(await prisma.appointmentRequest.count({ where: { clinicId, phone: `+93${p.slice(1)}` } })).toBe(0);
  });
});
