import { Injectable } from "@nestjs/common";
import type { AdminResetPasswordInput, CreateUserInput, PaginationQuery, UpdateUserInput } from "@arya-hms/shared";
import { softDelete, type Prisma } from "@arya-hms/db";
import { AppError } from "../common/app-error";
import { Page, skipTake } from "../common/page";
import { ActivityService } from "../audit/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { PasswordService } from "../auth/password.service";
import { SessionService } from "../auth/session.service";
import { PrismaService } from "../prisma/prisma.service";

/** Fields returned to clients. Password hashes and lockout internals never leave the API. */
const userSelect = {
  id: true,
  email: true,
  fullName: true,
  locale: true,
  digitStyle: true,
  theme: true,
  isActive: true,
  lockedUntil: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  roles: { select: { role: { select: { id: true, key: true, name: true } } } },
  permissions: { select: { permission: { select: { key: true } } } },
} satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof userSelect }>;

const present = (u: UserRow) => ({
  id: u.id,
  email: u.email,
  fullName: u.fullName,
  locale: u.locale,
  digitStyle: u.digitStyle,
  theme: u.theme,
  isActive: u.isActive,
  isLocked: !!u.lockedUntil && u.lockedUntil > new Date(),
  lastLoginAt: u.lastLoginAt,
  createdAt: u.createdAt,
  updatedAt: u.updatedAt,
  roles: u.roles.map((r) => r.role),
  extraPermissions: u.permissions.map((p) => p.permission.key),
});

export type UserView = ReturnType<typeof present>;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly activity: ActivityService,
  ) {}

  private async assertRolesInClinic(roleIds: string[]) {
    // Scoped query: roles from another clinic are simply not found.
    const count = await this.prisma.db.role.count({ where: { id: { in: roleIds } } });
    if (count !== new Set(roleIds).size) throw AppError.validation([{ path: "roleIds", message: "validation.role_not_found" }]);
  }

  private async permissionIds(keys: string[]): Promise<string[]> {
    if (!keys.length) return [];
    const rows = await this.prisma.base.permission.findMany({ where: { key: { in: keys } }, select: { id: true } });
    return rows.map((r) => r.id);
  }

  async list(query: PaginationQuery): Promise<Page<UserView>> {
    const where: Prisma.UserWhereInput = query.q
      ? { OR: [{ fullName: { contains: query.q, mode: "insensitive" } }, { email: { contains: query.q, mode: "insensitive" } }] }
      : {};
    const orderBy: Prisma.UserOrderByWithRelationInput =
      query.sort === "-createdAt" ? { createdAt: "desc" } : query.sort === "email" ? { email: "asc" } : { fullName: "asc" };
    const [rows, total] = await Promise.all([
      this.prisma.db.user.findMany({ where, orderBy, select: userSelect, ...skipTake(query) }),
      this.prisma.db.user.count({ where }),
    ]);
    return Page.of(rows.map(present), total, query);
  }

  async get(id: string): Promise<UserView> {
    const row = await this.prisma.db.user.findUnique({ where: { id }, select: userSelect });
    if (!row) throw AppError.notFound();
    return present(row);
  }

  async create(input: CreateUserInput, actor: AuthUser): Promise<UserView> {
    await this.assertRolesInClinic(input.roleIds);
    const existing = await this.prisma.auth.user.findFirst({ where: { email: input.email }, select: { id: true } });
    if (existing) throw AppError.conflict([{ path: "email", message: "validation.email_taken" }]);
    const permissionIds = await this.permissionIds(input.extraPermissions);
    const row = await this.prisma.db.user.create({
      data: {
        email: input.email,
        fullName: input.fullName,
        locale: input.locale,
        digitStyle: input.locale === "en" ? "latin" : "persian",
        passwordHash: await this.passwords.hash(input.password),
        passwordChangedAt: new Date(),
        createdById: actor.id,
        roles: { create: input.roleIds.map((roleId) => ({ roleId })) },
        permissions: { create: permissionIds.map((permissionId) => ({ permissionId, createdById: actor.id })) },
      } as Prisma.UserUncheckedCreateInput,
      select: userSelect,
    });
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "user.created", entityType: "user", entityId: row.id });
    return present(row);
  }

  async update(id: string, input: UpdateUserInput, actor: AuthUser): Promise<UserView> {
    await this.get(id);
    if (id === actor.id && input.isActive === false) throw AppError.validation([{ path: "isActive", message: "validation.cannot_disable_self" }]);
    if (input.roleIds) await this.assertRolesInClinic(input.roleIds);
    const permissionIds = input.extraPermissions ? await this.permissionIds(input.extraPermissions) : undefined;
    const { roleIds, extraPermissions: _extra, ...fields } = input;

    const row = await this.prisma.db.user.update({
      where: { id },
      data: {
        ...fields,
        updatedById: actor.id,
        ...(roleIds ? { roles: { deleteMany: {}, create: roleIds.map((roleId) => ({ roleId })) } } : {}),
        ...(permissionIds
          ? { permissions: { deleteMany: {}, create: permissionIds.map((permissionId) => ({ permissionId, createdById: actor.id })) } }
          : {}),
      },
      select: userSelect,
    });
    if (input.isActive === false) await this.sessions.revokeAllForUser(id, "deactivated");
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "user.updated", entityType: "user", entityId: id });
    return present(row);
  }

  async resetPassword(id: string, input: AdminResetPasswordInput, actor: AuthUser): Promise<void> {
    await this.get(id);
    await this.prisma.db.user.update({
      where: { id },
      data: {
        passwordHash: await this.passwords.hash(input.newPassword),
        passwordChangedAt: new Date(),
        failedLoginCount: 0,
        lockedUntil: null,
        updatedById: actor.id,
      },
    });
    await this.sessions.revokeAllForUser(id, "password_reset");
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "user.password_reset", entityType: "user", entityId: id });
  }

  async remove(id: string, actor: AuthUser): Promise<void> {
    if (id === actor.id) throw AppError.validation([{ path: "id", message: "validation.cannot_delete_self" }]);
    const count = await softDelete(this.prisma.db as never, "User", { id }, actor.id);
    if (!count) throw AppError.notFound();
    await this.sessions.revokeAllForUser(id, "deleted");
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "user.deleted", entityType: "user", entityId: id });
  }
}
