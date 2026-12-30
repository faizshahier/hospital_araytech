import { Injectable } from "@nestjs/common";
import { Prisma } from "@arya-hms/db";
import { type ServiceListQuery, type ServiceView, serviceSchema } from "@arya-hms/shared";
import type { z } from "zod";
import { AppError } from "../common/app-error";
import { Page, skipTake } from "../common/page";
import { AuditService } from "../audit/audit.service";
import type { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { PublicSiteService } from "../public/public-site.service";

type ServiceData = z.output<typeof serviceSchema>;

const include = {
  doctors: {
    where: { doctor: { deletedAt: null } },
    orderBy: { doctor: { displayOrder: "asc" } },
    select: { price: true, doctor: { select: { id: true, nameLatin: true, nameLocal: true } } },
  },
} satisfies Prisma.ServiceInclude;
type Row = Prisma.ServiceGetPayload<{ include: typeof include }>;

const money = (d: Prisma.Decimal | null) => (d === null ? null : d.toFixed(2));

/** The clinic's service catalog: prices, durations, categories and which doctors provide each service. */
@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly site: PublicSiteService,
  ) {}

  present(r: Row): ServiceView {
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      nameLocal: r.nameLocal as ServiceView["nameLocal"],
      category: r.category,
      description: (r.description ?? {}) as ServiceView["description"],
      price: r.price.toFixed(2),
      durationMinutes: r.durationMinutes,
      isActive: r.isActive,
      doctors: r.doctors.map((d) => ({ id: d.doctor.id, nameLatin: d.doctor.nameLatin, nameLocal: d.doctor.nameLocal as Record<string, string>, price: money(d.price) })),
    };
  }

  /** Every service (for pickers such as the invoice form). */
  async all(includeInactive: boolean): Promise<ServiceView[]> {
    const rows = await this.prisma.db.service.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ category: "asc" }, { name: "asc" }],
      include,
    });
    return rows.map((r) => this.present(r));
  }

  async list(q: ServiceListQuery) {
    const where: Prisma.ServiceWhereInput = {
      ...(q.status ? { isActive: q.status === "active" } : {}),
      ...(q.category ? { category: q.category } : {}),
      ...(q.doctorId ? { doctors: { some: { doctorId: q.doctorId } } } : {}),
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: "insensitive" } },
              { code: { contains: q.q, mode: "insensitive" } },
              { nameLocal: { path: ["fa"], string_contains: q.q } },
              { nameLocal: { path: ["ps"], string_contains: q.q } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.db.service.findMany({ where, orderBy: [{ category: "asc" }, { name: "asc" }], include, ...skipTake(q) }),
      this.prisma.db.service.count({ where }),
    ]);
    return Page.of(
      rows.map((r) => this.present(r)),
      total,
      q,
    );
  }

  /** Distinct categories in use (for the filter and the form's suggestions). */
  async categories(): Promise<string[]> {
    const rows = await this.prisma.db.service.findMany({ where: { category: { not: null } }, distinct: ["category"], select: { category: true }, orderBy: { category: "asc" } });
    return rows.map((r) => r.category!).filter(Boolean);
  }

  async get(id: string): Promise<ServiceView> {
    const row = await this.prisma.db.service.findFirst({ where: { id }, include });
    if (!row) throw AppError.notFound();
    return this.present(row);
  }

  private async checkDoctors(doctors: ServiceData["doctors"]) {
    if (!doctors?.length) return;
    const ids = doctors.map((d) => d.doctorId);
    const found = await this.prisma.db.doctor.count({ where: { id: { in: ids } } });
    if (found !== ids.length) throw AppError.validation([{ path: "doctors", message: "validation.doctor_not_found" }]);
  }

  private data(input: ServiceData) {
    return {
      code: input.code,
      name: input.name,
      nameLocal: input.nameLocal,
      category: input.category,
      description: input.description,
      price: new Prisma.Decimal(input.price),
      durationMinutes: input.durationMinutes,
      isActive: input.isActive,
    };
  }

  async create(input: ServiceData, actor: AuthUser): Promise<ServiceView> {
    const dup = await this.prisma.db.service.findFirst({ where: { code: input.code, deletedAt: undefined }, select: { id: true } });
    if (dup) throw AppError.conflict([{ path: "code", message: "validation.code_taken" }]);
    await this.checkDoctors(input.doctors);
    const row = await this.prisma.db.service.create({
      data: {
        ...this.data(input),
        clinicId: actor.clinicId,
        createdById: actor.id,
        doctors: { create: (input.doctors ?? []).map((d) => ({ clinicId: actor.clinicId, doctorId: d.doctorId, price: d.price === null ? null : new Prisma.Decimal(d.price) })) },
      } as Prisma.ServiceUncheckedCreateInput,
      include,
    });
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "create", entityType: "service", entityId: row.id, after: { code: input.code, price: input.price } });
    await this.site.refreshWebsite(actor.clinicId);
    return this.present(row);
  }

  /** Replace a service. A new price applies to new invoices only (invoice lines keep their own price). */
  async update(id: string, input: ServiceData, actor: AuthUser): Promise<ServiceView> {
    const current = await this.prisma.db.service.findFirst({ where: { id } });
    if (!current) throw AppError.notFound();
    if (input.code !== current.code) {
      const dup = await this.prisma.db.service.findFirst({ where: { code: input.code, id: { not: id }, deletedAt: undefined }, select: { id: true } });
      if (dup) throw AppError.conflict([{ path: "code", message: "validation.code_taken" }]);
    }
    await this.checkDoctors(input.doctors);
    const row = await this.prisma.db.$transaction(async (tx) => {
      await tx.service.update({ where: { id }, data: { ...this.data(input), updatedById: actor.id } });
      if (input.doctors) {
        await tx.doctorService.deleteMany({ where: { serviceId: id } });
        if (input.doctors.length) {
          await tx.doctorService.createMany({
            data: input.doctors.map((d) => ({ serviceId: id, doctorId: d.doctorId, price: d.price === null ? null : new Prisma.Decimal(d.price) })) as Prisma.DoctorServiceCreateManyInput[],
          });
        }
      }
      return tx.service.findFirstOrThrow({ where: { id }, include });
    });
    await this.audit.record({
      clinicId: actor.clinicId,
      actorId: actor.id,
      action: "update",
      entityType: "service",
      entityId: id,
      before: { price: current.price.toFixed(2), isActive: current.isActive },
      after: { price: row.price.toFixed(2), isActive: row.isActive },
    });
    await this.site.refreshWebsite(actor.clinicId);
    return this.present(row);
  }

  /**
   * Remove a service. A service already used on invoices, appointments or treatments is archived (kept for
   * history, hidden everywhere else); an unused one is deleted for good.
   */
  async remove(id: string, actor: AuthUser): Promise<{ mode: "deleted" | "archived" }> {
    const row = await this.prisma.db.service.findFirst({
      where: { id },
      select: { id: true, code: true, _count: { select: { invoiceItems: true, appointmentServices: true, treatments: true } } },
    });
    if (!row) throw AppError.notFound();
    const used = row._count.invoiceItems + row._count.appointmentServices + row._count.treatments > 0;
    if (used) {
      await this.prisma.db.service.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, updatedById: actor.id } });
    } else {
      await this.prisma.base.service.delete({ where: { id, clinicId: actor.clinicId } });
    }
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "delete", entityType: "service", entityId: id, before: { code: row.code }, after: { mode: used ? "archived" : "deleted" } });
    await this.site.refreshWebsite(actor.clinicId);
    return { mode: used ? "archived" : "deleted" };
  }
}
