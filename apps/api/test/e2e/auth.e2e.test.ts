/**
 * End-to-end: real HTTP through the full Nest app against the TEST database.
 * Each run creates its own clinic and users (unique emails), so runs never collide.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import argon2 from "argon2";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, permissionGroup } from "@arya-hms/shared";
import { createPrismaClient, type PrismaClient } from "@arya-hms/db";
import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/bootstrap";

const PASSWORD = "Test-Password-2026";
const run = randomUUID().slice(0, 8);
const adminEmail = `admin-${run}@e2e.test`;
const receptionEmail = `reception-${run}@e2e.test`;
const lockEmail = `lock-${run}@e2e.test`;
const otherClinicEmail = `other-${run}@e2e.test`;

let app: NestExpressApplication;
let prisma: PrismaClient;
let otherClinicUserId: string;

/** Cookie header value from a response's Set-Cookie list. */
function cookiesFrom(res: request.Response): string {
  const raw = res.headers["set-cookie"] as unknown as string[] | undefined;
  return (raw ?? []).map((c) => c.split(";")[0]).join("; ");
}

function cookieValue(res: request.Response, name: string): string | undefined {
  const raw = (res.headers["set-cookie"] as unknown as string[] | undefined) ?? [];
  return raw.map((c) => c.split(";")[0]!).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
}

async function login(email: string, password = PASSWORD) {
  return request(app.getHttpServer()).post("/api/v1/auth/login").send({ email, password });
}

async function createClinicWithUsers(slug: string, users: { email: string; role: keyof typeof DEFAULT_ROLE_PERMISSIONS }[]) {
  const clinic = await prisma.clinic.create({ data: { name: slug, slug } });
  const permissions = await prisma.permission.findMany();
  const permId = new Map(permissions.map((p) => [p.key, p.id]));
  const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
  const ids: string[] = [];
  for (const u of users) {
    const role = await prisma.role.upsert({
      where: { clinicId_key: { clinicId: clinic.id, key: u.role } },
      update: {},
      create: {
        clinicId: clinic.id,
        key: u.role,
        name: u.role,
        isSystem: true,
        permissions: { create: DEFAULT_ROLE_PERMISSIONS[u.role].map((k) => ({ permissionId: permId.get(k)! })) },
      },
    });
    const user = await prisma.user.create({
      data: { clinicId: clinic.id, email: u.email, fullName: u.email, passwordHash: hash, roles: { create: { roleId: role.id } } },
    });
    ids.push(user.id);
  }
  return { clinicId: clinic.id, userIds: ids };
}

beforeAll(async () => {
  prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL });
  await prisma.permission.createMany({
    data: ALL_PERMISSIONS.map((key) => ({ key, group: permissionGroup(key) })),
    skipDuplicates: true,
  });
  await createClinicWithUsers(`e2e-${run}`, [
    { email: adminEmail, role: "super_admin" },
    { email: receptionEmail, role: "receptionist" },
    { email: lockEmail, role: "receptionist" },
  ]);
  const other = await createClinicWithUsers(`e2e-other-${run}`, [{ email: otherClinicEmail, role: "receptionist" }]);
  otherClinicUserId = other.userIds[0]!;

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();
});

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe("auth", () => {
  it("rejects wrong passwords with a translation key", async () => {
    const res = await login(adminEmail, "wrong-password-1");
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      success: false,
      error: { code: "INVALID_CREDENTIALS", message: "errors.auth.invalid_credentials" },
    });
  });

  it("validates input and strips unknown fields", async () => {
    const res = await request(app.getHttpServer()).post("/api/v1/auth/login").send({ email: "nope", password: "" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_FAILED");
    expect(res.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: "email", message: "validation.email_invalid" })]),
    );
  });

  it("logs in with httpOnly cookies and never returns secrets", async () => {
    const res = await login(adminEmail.toUpperCase());
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.email).toBe(adminEmail);
    expect(res.body.data.permissions).toContain("users.manage");
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|password_hash|\$argon2/);
    const raw = (res.headers["set-cookie"] as unknown as string[]).join("\n");
    expect(raw).toMatch(/dk_access=[^;]+;.*HttpOnly/);
    expect(raw).toMatch(/dk_refresh=[^;]+;.*Path=\/api\/v1\/auth;.*HttpOnly/);
    expect(raw).toMatch(/SameSite=Lax/);
  });

  it("returns the current user from the access cookie", async () => {
    const cookies = cookiesFrom(await login(adminEmail));
    const me = await request(app.getHttpServer()).get("/api/v1/auth/me").set("Cookie", cookies);
    expect(me.status).toBe(200);
    expect(me.body.data.roles[0].key).toBe("super_admin");
  });

  it("requires a session", async () => {
    const res = await request(app.getHttpServer()).get("/api/v1/auth/me");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rotates refresh tokens and revokes the family when an old one is reused", async () => {
    const first = await login(adminEmail);
    const oldRefresh = cookieValue(first, "dk_refresh")!;

    const rotated = await request(app.getHttpServer()).post("/api/v1/auth/refresh").set("Cookie", `dk_refresh=${oldRefresh}`);
    expect(rotated.status).toBe(200);
    const newRefresh = cookieValue(rotated, "dk_refresh")!;
    const newAccess = cookieValue(rotated, "dk_access")!;
    expect(newRefresh).not.toBe(oldRefresh);

    // Someone replays the stolen old token → whole family revoked
    const replay = await request(app.getHttpServer()).post("/api/v1/auth/refresh").set("Cookie", `dk_refresh=${oldRefresh}`);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe("REFRESH_REUSED");

    // The legitimate new tokens no longer work either
    const again = await request(app.getHttpServer()).post("/api/v1/auth/refresh").set("Cookie", `dk_refresh=${newRefresh}`);
    expect(again.status).toBe(401);
    const me = await request(app.getHttpServer()).get("/api/v1/auth/me").set("Cookie", `dk_access=${newAccess}`);
    expect(me.status).toBe(401);
  });

  it("ends the session on logout (access token stops working immediately)", async () => {
    const res = await login(adminEmail);
    const cookies = cookiesFrom(res);
    const out = await request(app.getHttpServer())
      .post("/api/v1/auth/logout")
      .set("Cookie", `dk_refresh=${cookieValue(res, "dk_refresh")}`);
    expect(out.status).toBe(200);
    const me = await request(app.getHttpServer()).get("/api/v1/auth/me").set("Cookie", cookies);
    expect(me.status).toBe(401);
  });

  it("locks the account after 5 wrong passwords", async () => {
    for (let i = 0; i < 4; i += 1) expect((await login(lockEmail, `wrong-${i}-password`)).status).toBe(401);
    const fifth = await login(lockEmail, "wrong-5-password");
    expect(fifth.status).toBe(423);
    expect(fifth.body.error.code).toBe("ACCOUNT_LOCKED");
    // Even the right password is refused while locked
    expect((await login(lockEmail)).status).toBe(423);
  });
});

describe("permissions and clinic scoping", () => {
  it("forbids a receptionist from managing users (enforced by the API)", async () => {
    const cookies = cookiesFrom(await login(receptionEmail));
    const res = await request(app.getHttpServer()).get("/api/v1/users").set("Cookie", cookies);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("lists only the admin's own clinic users, with pagination meta", async () => {
    const cookies = cookiesFrom(await login(adminEmail));
    const res = await request(app.getHttpServer()).get("/api/v1/users?page=1&pageSize=2").set("Cookie", cookies);
    expect(res.status).toBe(200);
    expect(res.body.meta).toMatchObject({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
    const all = await request(app.getHttpServer()).get("/api/v1/users?pageSize=100").set("Cookie", cookies);
    const emails = all.body.data.map((u: { email: string }) => u.email);
    expect(emails).not.toContain(otherClinicEmail);
    // Another clinic's user cannot be read by id
    const foreign = await request(app.getHttpServer()).get(`/api/v1/users/${otherClinicUserId}`).set("Cookie", cookies);
    expect(foreign.status).toBe(404);
  });

  it("creates a user with an individually granted cms.edit permission", async () => {
    const cookies = cookiesFrom(await login(adminEmail));
    const roles = await request(app.getHttpServer()).get("/api/v1/roles").set("Cookie", cookies);
    const receptionRole = roles.body.data.find((r: { key: string }) => r.key === "receptionist");
    const email = `editor-${run}@e2e.test`;
    const created = await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Cookie", cookies)
      .send({ email, fullName: "Web Editor", password: PASSWORD, roleIds: [receptionRole.id], extraPermissions: ["cms.edit"], locale: "ps" });
    expect(created.status).toBe(201);
    expect(created.body.data.extraPermissions).toEqual(["cms.edit"]);

    const me = await request(app.getHttpServer()).get("/api/v1/auth/me").set("Cookie", cookiesFrom(await login(email)));
    expect(me.body.data.permissions).toEqual(expect.arrayContaining(["cms.edit", "patients.create"]));
    expect(me.body.data.permissions).not.toContain("users.manage");
  });

  it("keeps all permissions on the Super Admin role", async () => {
    const cookies = cookiesFrom(await login(adminEmail));
    const roles = await request(app.getHttpServer()).get("/api/v1/roles").set("Cookie", cookies);
    const sa = roles.body.data.find((r: { key: string }) => r.key === "super_admin");
    const res = await request(app.getHttpServer()).patch(`/api/v1/roles/${sa.id}`).set("Cookie", cookies).send({ permissions: [] });
    expect(res.status).toBe(200);
    expect(res.body.data.permissions.length).toBe(ALL_PERMISSIONS.length);
  });
});

describe("health and docs", () => {
  it("reports database and redis", async () => {
    const res = await request(app.getHttpServer()).get("/api/v1/health");
    expect(res.status).toBe(200);
    expect(res.body.data.info).toMatchObject({ database: { status: "up" }, redis: { status: "up" } });
  });
});
