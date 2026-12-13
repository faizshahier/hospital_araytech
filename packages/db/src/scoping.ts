/**
 * Central multi-tenancy and soft-delete rules (master prompt A4, B2).
 *
 * `scopedClient(base, () => clinicId)` returns a Prisma client where every query on a clinic-owned model is
 * automatically limited to the current clinic, and every create is stamped with it. Services never add
 * clinic_id by hand. A create that names a different clinic_id is rejected.
 *
 * Soft-deleted rows (deleted_at IS NOT NULL) are hidden from top-level reads unless the query filters on
 * deletedAt explicitly. `delete`/`deleteMany` on those models are blocked — use `softDelete`.
 * Note: Prisma extensions do not rewrite nested `include` reads; filter nested soft-deletable relations explicitly.
 */
import { Prisma, type PrismaClient } from "./generated/prisma/client";

/** Models that do NOT carry clinic_id (global catalogs, join tables, auth infrastructure). */
const UNSCOPED_MODELS = new Set<string>([
  "Clinic",
  "Permission",
  "UserRole",
  "RolePermission",
  "UserPermission",
  "DoctorSpecialty",
  "RefreshToken",
  "LoginAttempt",
  "NumberSequence",
]);

/** Models with a deleted_at column. */
export const SOFT_DELETE_MODELS = new Set<string>([
  "User",
  "Patient",
  "Appointment",
  "Doctor",
  "Page",
  "PageSection",
  "ServicePublic",
  "Faq",
  "Credential",
  "MediaAsset",
  "MedicalRecord",
  "Service",
]);

const ALL_MODELS: string[] = Object.values(Prisma.ModelName);
export const CLINIC_SCOPED_MODELS = new Set<string>(ALL_MODELS.filter((m) => !UNSCOPED_MODELS.has(m)));

export class ClinicScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClinicScopeError";
  }
}

const WHERE_OPS = new Set([
  "findMany",
  "findFirst",
  "findFirstOrThrow",
  "findUnique",
  "findUniqueOrThrow",
  "count",
  "aggregate",
  "groupBy",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "delete",
  "deleteMany",
  "upsert",
]);
const READ_OPS = new Set([
  "findMany",
  "findFirst",
  "findFirstOrThrow",
  "findUnique",
  "findUniqueOrThrow",
  "count",
  "aggregate",
  "groupBy",
]);

type AnyArgs = Record<string, unknown> & { where?: Record<string, unknown>; data?: unknown; create?: unknown };

function stamp(data: unknown, clinicId: string, model: string): unknown {
  if (Array.isArray(data)) return data.map((d) => stamp(d, clinicId, model));
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    if (record.clinicId !== undefined && record.clinicId !== clinicId) {
      throw new ClinicScopeError(`Refusing to write ${model} for another clinic`);
    }
    return { ...record, clinicId };
  }
  return data;
}

function hasDeletedAtFilter(where: Record<string, unknown> | undefined): boolean {
  return !!where && Object.prototype.hasOwnProperty.call(where, "deletedAt");
}

/** Soft-delete filter only (no clinic scoping) — used for auth flows that run before a clinic is known. */
export function withSoftDelete(base: PrismaClient) {
  return base.$extends({
    name: "soft-delete",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!SOFT_DELETE_MODELS.has(model)) return query(args);
          const a = (args ?? {}) as AnyArgs;
          if ((operation === "delete" || operation === "deleteMany") && !a.__hardDelete) {
            throw new ClinicScopeError(`${model} is soft-deleted; use softDelete() instead of ${operation}()`);
          }
          if (READ_OPS.has(operation) && !hasDeletedAtFilter(a.where)) {
            a.where = { ...(a.where ?? {}), deletedAt: null };
          }
          return query(a);
        },
      },
    },
  });
}

export function scopedClient(base: PrismaClient, getClinicId: () => string | undefined) {
  return withSoftDelete(base).$extends({
    name: "clinic-scope",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!CLINIC_SCOPED_MODELS.has(model)) return query(args);
          const clinicId = getClinicId();
          if (!clinicId) throw new ClinicScopeError(`No clinic in context for ${model}.${operation}`);
          const a = { ...((args ?? {}) as AnyArgs) };

          if (WHERE_OPS.has(operation)) a.where = { ...(a.where ?? {}), clinicId };
          if (operation === "create" || operation === "createMany" || operation === "createManyAndReturn") {
            a.data = stamp(a.data, clinicId, model);
          }
          if (operation === "upsert") a.create = stamp(a.create, clinicId, model);
          return query(a);
        },
      },
    },
  });
}

export type ScopedPrismaClient = ReturnType<typeof scopedClient>;

/** Set deleted_at on a soft-deletable row. Works on any client (scoped or not). */
export async function softDelete(
  client: { [k: string]: unknown },
  model: string,
  where: Record<string, unknown>,
  actorId?: string,
): Promise<number> {
  if (!SOFT_DELETE_MODELS.has(model)) throw new ClinicScopeError(`${model} does not support soft delete`);
  const delegateName = model.charAt(0).toLowerCase() + model.slice(1);
  const delegate = client[delegateName] as {
    updateMany: (args: unknown) => Promise<{ count: number }>;
  };
  const data: Record<string, unknown> = { deletedAt: new Date() };
  if (actorId) data.updatedById = actorId;
  const result = await delegate.updateMany({ where: { ...where, deletedAt: null }, data });
  return result.count;
}
