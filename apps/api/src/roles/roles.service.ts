import { Injectable } from "@nestjs/common";
import { ALL_PERMISSIONS, SYSTEM_ROLES, permissionGroup, type CreateRoleInput, type UpdateRoleInput } from "@arya-hms/shared";
import type { Prisma } from "@arya-hms/db";
import { AppError } from "../common/app-error";
import { ActivityService } from "../audit/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";

const roleSelect = {
  id: true,
  key: true,
  name: true,
  description: true,
  isSystem: true,
  createdAt: true,
  updatedAt: true,
  permissions: { select: { permission: { select: { key: true } } } },
  _count: { select: { users: true } },
} satisfies Prisma.RoleSelect;

type RoleRow = Prisma.RoleGetPayload<{ select: typeof roleSelect }>;

const present = (r: RoleRow) => ({
  id: r.id,
  key: r.key,
  name: r.name,
  description: r.description,
  isSystem: r.isSystem,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  permissions: r.permissions.map((p) => p.permission.key).sort(),
  userCount: r._count.users,
});

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  /** The permission catalog, grouped for the role editor. */
  catalog() {
    return ALL_PERMISSIONS.map((key) => ({ key, group: permissionGroup(key) }));
  }

  private async permissionIds(keys: readonly string[]) {
    const rows = await this.prisma.base.permission.findMany({ where: { key: { in: [...keys] } }, select: { id: true } });
    return rows.map((r) => ({ permissionId: r.id }));
  }

  async list() {
    const rows = await this.prisma.db.role.findMany({ orderBy: [{ isSystem: "desc" }, { name: "asc" }], select: roleSelect });
    return rows.map(present);
  }

  async create(input: CreateRoleInput, actor: AuthUser) {
    const taken = await this.prisma.db.role.findFirst({ where: { key: input.key }, select: { id: true } });
    if (taken) throw AppError.conflict([{ path: "key", message: "validation.role_key_taken" }]);
    const row = await this.prisma.db.role.create({
      data: {
        key: input.key,
        name: input.name,
        description: input.description ?? null,
        createdById: actor.id,
        permissions: { create: await this.permissionIds(input.permissions) },
      } as Prisma.RoleUncheckedCreateInput,
      select: roleSelect,
    });
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "role.created", entityType: "role", entityId: row.id });
    return present(row);
  }

  async update(id: string, input: UpdateRoleInput, actor: AuthUser) {
    const role = await this.prisma.db.role.findUnique({ where: { id }, select: { key: true } });
    if (!role) throw AppError.notFound();
    // Super Admin always keeps every permission, so nobody can lock the clinic out of its own settings.
    const permissions = role.key === SYSTEM_ROLES.SUPER_ADMIN ? ALL_PERMISSIONS : input.permissions;
    const row = await this.prisma.db.role.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        updatedById: actor.id,
        ...(permissions ? { permissions: { deleteMany: {}, create: await this.permissionIds(permissions) } } : {}),
      },
      select: roleSelect,
    });
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "role.updated", entityType: "role", entityId: id });
    return present(row);
  }

  async remove(id: string, actor: AuthUser) {
    const role = await this.prisma.db.role.findUnique({ where: { id }, select: { isSystem: true, _count: { select: { users: true } } } });
    if (!role) throw AppError.notFound();
    if (role.isSystem) throw AppError.validation([{ path: "id", message: "validation.system_role_locked" }]);
    if (role._count.users > 0) throw AppError.conflict([{ path: "id", message: "validation.role_in_use" }]);
    await this.prisma.db.role.delete({ where: { id } });
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "role.deleted", entityType: "role", entityId: id });
  }
}
