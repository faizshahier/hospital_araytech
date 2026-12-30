import { HttpStatus, Injectable } from "@nestjs/common";
import { Prisma } from "@arya-hms/db";
import {
  ACTIVE_APPOINTMENT_STATUSES,
  fromZonedWallTime,
  slugify,
  type DoctorAvailability,
  type DoctorData,
  type DoctorDetail,
  type DoctorListQuery,
  type DoctorSummary,
  type Locale,
  type PublicDoctor,
  type PublicSlot,
  type SpecialtyData,
  type SpecialtyView,
} from "@arya-hms/shared";
import { AppError } from "../common/app-error";
import { Page } from "../common/page";
import { ActivityService } from "../audit/activity.service";
import { AuditService } from "../audit/audit.service";
import type { AuthUser } from "../auth/auth.types";
import { mediaUrl } from "../cms/cms-document.service";
import { PrismaService } from "../prisma/prisma.service";
import { PublicSiteService } from "../public/public-site.service";
import { AppointmentsService } from "../appointments/appointments.service";
import { kabulPosition } from "../appointments/scheduling";

const PUBLIC_DAYS_AHEAD = 60;

const summaryInclude = {
  photo: { select: { storageKey: true, variants: true, altText: true, width: true, height: true, id: true } },
  specialties: { orderBy: { isPrimary: "desc" }, select: { specialty: { select: { id: true, name: true } } } },
  schedules: { orderBy: [{ weekday: "asc" }, { startMinute: "asc" }] },
  _count: { select: { services: true } },
} satisfies Prisma.DoctorInclude;
type SummaryRow = Prisma.DoctorGetPayload<{ include: typeof summaryInclude }>;

const detailInclude = {
  ...summaryInclude,
  user: { select: { id: true, fullName: true, email: true } },
  services: {
    where: { service: { deletedAt: null } },
    orderBy: { service: { name: "asc" } },
    select: { price: true, service: true },
  },
  _count: { select: { services: true, appointments: true, visits: true, prescriptions: true } },
} satisfies Prisma.DoctorInclude;
type DetailRow = Prisma.DoctorGetPayload<{ include: typeof detailInclude }>;

type Json = Record<string, string | null | undefined>;
const asText = (v: unknown) => (v ?? {}) as Record<string, string>;

/** Text in the page language, falling back to Dari, then English. */
function pick(value: unknown, locale: Locale): string {
  const v = (value ?? {}) as Json;
  return (v[locale] || v.fa || v.en || "").trim();
}

@Injectable()
export class DoctorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly appointments: AppointmentsService,
    private readonly activity: ActivityService,
    private readonly audit: AuditService,
    private readonly site: PublicSiteService,
  ) {}

  // ───────────── Availability ─────────────

  /** Today's hours, time off and booked appointments for each doctor, read in three queries. */
  private async today(doctorIds: string[]) {
    const now = new Date();
    const pos = kabulPosition(now);
    const [y, m, d] = pos.date.split("-").map(Number) as [number, number, number];
    const dayStart = fromZonedWallTime({ year: y, month: m, day: d, hour: 0, minute: 0 });
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);
    const [off, upcoming] = await Promise.all([
      this.prisma.db.doctorTimeOff.findMany({ where: { doctorId: { in: doctorIds }, startsAt: { lt: dayEnd }, endsAt: { gt: now } }, select: { doctorId: true, startsAt: true, endsAt: true } }),
      this.prisma.db.appointment.groupBy({
        by: ["doctorId"],
        where: { doctorId: { in: doctorIds }, status: { in: [...ACTIVE_APPOINTMENT_STATUSES] }, startsAt: { gte: now } },
        _count: { _all: true },
      }),
    ]);
    return { now, pos, dayStart, off, upcoming: new Map(upcoming.map((u) => [u.doctorId, u._count._all])) };
  }

  private availability(row: SummaryRow, ctx: Awaited<ReturnType<DoctorsService["today"]>>) {
    const todayHours = row.schedules.filter((b) => b.isActive && b.weekday === ctx.pos.weekday).map((b) => ({ startMinute: b.startMinute, endMinute: b.endMinute }));
    let availability: DoctorAvailability = "available";
    if (!row.isActive) availability = "inactive";
    else if (!todayHours.length) availability = "off_today";
    else {
      // On leave when time off covers what is left of today's working hours.
      const at = (minute: number) => new Date(ctx.dayStart.getTime() + minute * 60_000);
      const remaining = todayHours.map((h) => ({ start: new Date(Math.max(at(h.startMinute).getTime(), ctx.now.getTime())), end: at(h.endMinute) })).filter((h) => h.end > h.start);
      const offs = ctx.off.filter((o) => o.doctorId === row.id);
      if (!remaining.length) availability = "off_today";
      else if (offs.length && remaining.every((h) => offs.some((o) => o.startsAt <= h.start && o.endsAt >= h.end))) availability = "on_leave";
    }
    return { availability, todayHours };
  }

  private summary(row: SummaryRow, ctx: Awaited<ReturnType<DoctorsService["today"]>>): DoctorSummary {
    const variants = (row.photo?.variants ?? {}) as { thumb?: string };
    return {
      id: row.id,
      slug: row.slug,
      nameLatin: row.nameLatin,
      nameLocal: asText(row.nameLocal),
      professionalTitle: asText(row.professionalTitle),
      photoUrl: row.photo ? mediaUrl(row.photo.storageKey) : null,
      thumbUrl: row.photo ? mediaUrl(variants.thumb ?? row.photo.storageKey) : null,
      specialties: row.specialties.map((s) => ({ id: s.specialty.id, name: asText(s.specialty.name) })),
      serviceCount: row._count.services,
      isActive: row.isActive,
      showOnWebsite: row.showOnWebsite,
      onlineBooking: row.onlineBooking,
      ...this.availability(row, ctx),
      upcomingAppointments: ctx.upcoming.get(row.id) ?? 0,
    };
  }

  // ───────────── Staff screens ─────────────

  async list(q: DoctorListQuery) {
    const where: Prisma.DoctorWhereInput = {
      ...(q.status === "active" ? { isActive: true } : q.status === "inactive" ? { isActive: false } : {}),
      ...(q.specialtyId ? { specialties: { some: { specialtyId: q.specialtyId } } } : {}),
      ...(q.q
        ? {
            OR: [
              { nameLatin: { contains: q.q, mode: "insensitive" } },
              { nameLocal: { path: ["fa"], string_contains: q.q } },
              { nameLocal: { path: ["ps"], string_contains: q.q } },
              { phone: { contains: q.q } },
            ],
          }
        : {}),
    };
    // A clinic has tens of doctors, not thousands: availability is worked out in memory, then paged.
    const rows = await this.prisma.db.doctor.findMany({ where, orderBy: [{ displayOrder: "asc" }, { nameLatin: "asc" }], include: summaryInclude, take: 1000 });
    const ctx = await this.today(rows.map((r) => r.id));
    let items = rows.map((r) => this.summary(r, ctx));
    if (q.status === "available") items = items.filter((d) => d.availability === "available");
    if (q.status === "unavailable") items = items.filter((d) => d.availability !== "available");
    const start = (q.page - 1) * q.pageSize;
    return Page.of(items.slice(start, start + q.pageSize), items.length, q);
  }

  async get(id: string): Promise<DoctorDetail> {
    const row = await this.prisma.db.doctor.findFirst({ where: { id }, include: detailInclude });
    if (!row) throw AppError.notFound();
    return this.detail(row);
  }

  private async detail(row: DetailRow): Promise<DoctorDetail> {
    const ctx = await this.today([row.id]);
    return {
      ...this.summary(row, ctx),
      phone: row.phone,
      address: row.address,
      bio: asText(row.bio),
      qualifications: asText(row.qualifications),
      experienceYears: row.experienceYears,
      photoMediaId: row.photoMediaId,
      userId: row.userId,
      user: row.user,
      displayOrder: row.displayOrder,
      specialtyIds: row.specialties.map((s) => s.specialty.id),
      services: row.services.map((s) => ({
        serviceId: s.service.id,
        code: s.service.code,
        name: s.service.name,
        nameLocal: s.service.nameLocal as Record<string, string | null>,
        category: s.service.category,
        defaultPrice: s.service.price.toFixed(2),
        price: s.price ? s.price.toFixed(2) : null,
        durationMinutes: s.service.durationMinutes,
        isActive: s.service.isActive,
      })),
      schedule: row.schedules.map((s) => ({ id: s.id, weekday: s.weekday, startMinute: s.startMinute, endMinute: s.endMinute, slotMinutes: s.slotMinutes, isActive: s.isActive })),
      history: { appointments: row._count.appointments, visits: row._count.visits, prescriptions: row._count.prescriptions },
    };
  }

  /** Checks shared by create and update; returns the slug to store. */
  private async validate(input: DoctorData, selfId: string | null): Promise<string> {
    const errors: { path: string; message: string }[] = [];
    if (input.specialtyIds.length) {
      const found = await this.prisma.db.specialty.count({ where: { id: { in: input.specialtyIds } } });
      if (found !== new Set(input.specialtyIds).size) errors.push({ path: "specialtyIds", message: "validation.specialty_not_found" });
    }
    if (input.services.length) {
      const found = await this.prisma.db.service.count({ where: { id: { in: input.services.map((s) => s.serviceId) } } });
      if (found !== input.services.length) errors.push({ path: "services", message: "validation.service_not_found" });
    }
    if (input.photoMediaId) {
      const media = await this.prisma.db.mediaAsset.findFirst({ where: { id: input.photoMediaId, isPrivate: false }, select: { id: true } });
      if (!media) errors.push({ path: "photoMediaId", message: "validation.media_not_found" });
    }
    if (input.userId) {
      const user = await this.prisma.db.user.findFirst({ where: { id: input.userId }, select: { id: true } });
      if (!user) errors.push({ path: "userId", message: "validation.user_not_found" });
    }
    if (errors.length) throw AppError.validation(errors);
    if (input.userId) {
      const linked = await this.prisma.db.doctor.findFirst({ where: { userId: input.userId, ...(selfId ? { id: { not: selfId } } : {}) }, select: { id: true } });
      if (linked) throw new AppError("USER_ALREADY_LINKED", HttpStatus.CONFLICT, [{ path: "userId", message: "errors.doctors.user_linked" }]);
    }

    const wanted = input.slug ?? slugify(input.nameLatin);
    const taken = async (slug: string) => !!(await this.prisma.db.doctor.findFirst({ where: { slug, ...(selfId ? { id: { not: selfId } } : {}) }, select: { id: true } }));
    if (input.slug) {
      if (await taken(wanted)) throw new AppError("SLUG_TAKEN", HttpStatus.CONFLICT, [{ path: "slug", message: "errors.doctors.slug_taken" }]);
      return wanted;
    }
    // Generated slugs get a number when the name is already used ("dr-ahmad-2").
    for (let n = 1; n < 100; n++) {
      const candidate = n === 1 ? wanted : `${wanted}-${n}`;
      if (!(await taken(candidate))) return candidate;
    }
    return `${wanted}-${Date.now().toString(36)}`;
  }

  private columns(input: DoctorData, slug: string) {
    return {
      nameLatin: input.nameLatin,
      nameLocal: input.nameLocal,
      professionalTitle: input.professionalTitle,
      slug,
      photoMediaId: input.photoMediaId,
      phone: input.phone,
      address: input.address,
      bio: input.bio,
      qualifications: input.qualifications,
      experienceYears: input.experienceYears,
      userId: input.userId,
      isActive: input.isActive,
      showOnWebsite: input.showOnWebsite,
      onlineBooking: input.onlineBooking,
      displayOrder: input.displayOrder,
    };
  }

  private relations(input: DoctorData, clinicId: string) {
    return {
      specialties: input.specialtyIds.map((specialtyId, i) => ({ specialtyId, isPrimary: i === 0 })),
      services: input.services.map((s) => ({ clinicId, serviceId: s.serviceId, price: s.price === null ? null : new Prisma.Decimal(s.price) })),
    };
  }

  async create(input: DoctorData, actor: AuthUser): Promise<DoctorDetail> {
    const slug = await this.validate(input, null);
    const rel = this.relations(input, actor.clinicId);
    const row = await this.prisma.db.doctor.create({
      data: {
        ...this.columns(input, slug),
        clinicId: actor.clinicId,
        createdById: actor.id,
        specialties: { create: rel.specialties },
        services: { create: rel.services },
      } as Prisma.DoctorUncheckedCreateInput,
      include: detailInclude,
    });
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "create", entityType: "doctor", entityId: row.id, after: { fields: Object.keys(input) } });
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "doctor.created", entityType: "doctor", entityId: row.id });
    await this.site.refreshWebsite(actor.clinicId);
    return this.detail(row);
  }

  async update(id: string, input: DoctorData, actor: AuthUser): Promise<DoctorDetail> {
    const exists = await this.prisma.db.doctor.findFirst({ where: { id }, select: { id: true } });
    if (!exists) throw AppError.notFound();
    const slug = await this.validate(input, id);
    const rel = this.relations(input, actor.clinicId);
    const row = await this.prisma.db.$transaction(async (tx) => {
      await tx.doctorSpecialty.deleteMany({ where: { doctorId: id } });
      await tx.doctorService.deleteMany({ where: { doctorId: id } });
      return tx.doctor.update({
        where: { id },
        data: {
          ...this.columns(input, slug),
          updatedById: actor.id,
          specialties: { create: rel.specialties },
          services: { create: rel.services },
        } as Prisma.DoctorUncheckedUpdateInput,
        include: detailInclude,
      });
    });
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "update", entityType: "doctor", entityId: id, after: { fields: Object.keys(input) } });
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "doctor.profile_updated", entityType: "doctor", entityId: id });
    await this.site.refreshWebsite(actor.clinicId);
    return this.detail(row);
  }

  /**
   * A doctor with appointments, visits or prescriptions is archived (history keeps their name; they disappear
   * from lists, booking and the website). A doctor with no history is deleted for good.
   */
  async remove(id: string, actor: AuthUser): Promise<{ mode: "deleted" | "archived" }> {
    const row = await this.prisma.db.doctor.findFirst({
      where: { id },
      select: { id: true, nameLatin: true, _count: { select: { appointments: true, visits: true, prescriptions: true, medicalRecords: true } } },
    });
    if (!row) throw AppError.notFound();
    const c = row._count;
    const archived = c.appointments + c.visits + c.prescriptions + c.medicalRecords > 0;
    if (archived) {
      // The user link is released so the account can be linked to another doctor record.
      await this.prisma.db.doctor.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, userId: null, updatedById: actor.id } });
    } else {
      await this.prisma.base.doctor.delete({ where: { id, clinicId: actor.clinicId } });
    }
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "delete", entityType: "doctor", entityId: id, after: { mode: archived ? "archived" : "deleted" } });
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: archived ? "doctor.archived" : "doctor.deleted", entityType: "doctor", entityId: id });
    await this.site.refreshWebsite(actor.clinicId);
    return { mode: archived ? "archived" : "deleted" };
  }

  /** Staff accounts a doctor record can be linked to (and which doctor each is linked to now). */
  async linkableUsers() {
    const users = await this.prisma.db.user.findMany({
      where: { isActive: true },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, email: true, doctor: { select: { id: true } } },
      take: 500,
    });
    return users.map((u) => ({ id: u.id, fullName: u.fullName, email: u.email, doctorId: u.doctor?.id ?? null }));
  }

  refreshWebsite(clinicId: string) {
    return this.site.refreshWebsite(clinicId);
  }

  // ───────────── Specialties ─────────────

  async specialties(): Promise<SpecialtyView[]> {
    const rows = await this.prisma.db.specialty.findMany({
      orderBy: { key: "asc" },
      include: { _count: { select: { doctors: { where: { doctor: { deletedAt: null } } } } } },
    });
    return rows.map((r) => ({ id: r.id, key: r.key, name: asText(r.name), doctorCount: r._count.doctors }));
  }

  async createSpecialty(input: SpecialtyData, actor: AuthUser): Promise<SpecialtyView> {
    const base = slugify(input.name.en).replace(/-/g, "_");
    let key = base;
    for (let n = 2; await this.prisma.db.specialty.findFirst({ where: { key }, select: { id: true } }); n++) key = `${base}_${n}`;
    const row = await this.prisma.db.specialty.create({ data: { key, name: input.name, clinicId: actor.clinicId } as Prisma.SpecialtyUncheckedCreateInput });
    await this.site.refreshWebsite(actor.clinicId);
    return { id: row.id, key: row.key, name: asText(row.name), doctorCount: 0 };
  }

  async updateSpecialty(id: string, input: SpecialtyData, actor: AuthUser): Promise<SpecialtyView> {
    const res = await this.prisma.db.specialty.updateMany({ where: { id }, data: { name: input.name } });
    if (!res.count) throw AppError.notFound();
    await this.site.refreshWebsite(actor.clinicId);
    return (await this.specialties()).find((s) => s.id === id)!;
  }

  /** Only a specialty no doctor uses can be removed. */
  async removeSpecialty(id: string) {
    const row = await this.prisma.db.specialty.findFirst({ where: { id }, include: { _count: { select: { doctors: true } } } });
    if (!row) throw AppError.notFound();
    if (row._count.doctors) throw AppError.conflict([{ path: "specialty", message: "validation.specialty_in_use" }]);
    await this.prisma.db.specialty.deleteMany({ where: { id } });
    return { deleted: true };
  }

  // ───────────── Public website ─────────────

  private publicInclude = {
    ...summaryInclude,
    services: {
      where: { service: { isActive: true, deletedAt: null } },
      orderBy: { service: { name: "asc" } },
      select: { service: { select: { id: true, name: true, nameLocal: true, description: true, durationMinutes: true } } },
    },
  } satisfies Prisma.DoctorInclude;

  private present(row: Prisma.DoctorGetPayload<{ include: DoctorsService["publicInclude"] }>, locale: Locale): PublicDoctor {
    const latin = locale === "en";
    return {
      id: row.id,
      slug: row.slug ?? row.id,
      name: (latin ? row.nameLatin : pick(row.nameLocal, locale)) || row.nameLatin,
      nameLatin: row.nameLatin,
      title: pick(row.professionalTitle, locale),
      photo: row.photo
        ? { id: row.photo.id, url: mediaUrl(row.photo.storageKey), width: row.photo.width, height: row.photo.height, alt: pick(row.photo.altText, locale) || (latin ? row.nameLatin : pick(row.nameLocal, locale)) || row.nameLatin }
        : null,
      specialties: row.specialties.map((s) => pick(s.specialty.name, locale)).filter(Boolean),
      bio: pick(row.bio, locale),
      qualifications: pick(row.qualifications, locale),
      experienceYears: row.experienceYears,
      schedule: row.schedules.filter((b) => b.isActive).map((b) => ({ weekday: b.weekday, startMinute: b.startMinute, endMinute: b.endMinute })),
      services: row.services.map(({ service: s }) => ({
        id: s.id,
        name: (latin ? s.name : pick(s.nameLocal, locale)) || s.name,
        description: pick(s.description, locale),
        durationMinutes: s.durationMinutes,
      })),
      onlineBooking: row.onlineBooking,
    };
  }

  async publicList(locale: Locale): Promise<PublicDoctor[]> {
    await this.site.enterPublicClinic();
    const rows = await this.prisma.db.doctor.findMany({
      where: { isActive: true, showOnWebsite: true },
      orderBy: [{ displayOrder: "asc" }, { nameLatin: "asc" }],
      include: this.publicInclude,
    });
    return rows.map((r) => this.present(r, locale));
  }

  async publicGet(slug: string, locale: Locale): Promise<PublicDoctor> {
    await this.site.enterPublicClinic();
    const row = await this.prisma.db.doctor.findFirst({ where: { slug, isActive: true, showOnWebsite: true }, include: this.publicInclude });
    if (!row) throw AppError.notFound();
    return this.present(row, locale);
  }

  /** Free start times of one day for the website form (taken times are not shown at all). */
  async publicSlots(doctorId: string, date: string, serviceId?: string): Promise<PublicSlot[]> {
    await this.site.enterPublicClinic();
    const doctor = await this.prisma.db.doctor.findFirst({ where: { id: doctorId, isActive: true, showOnWebsite: true, onlineBooking: true }, select: { id: true } });
    if (!doctor) throw AppError.notFound();
    const today = kabulPosition(new Date()).date;
    const last = new Date(Date.parse(`${today}T00:00:00Z`) + PUBLIC_DAYS_AHEAD * 86_400_000).toISOString().slice(0, 10);
    if (date < today || date > last) return [];
    const slots = await this.appointments.slots(doctorId, date, serviceId);
    return slots.filter((s) => s.available).map((s) => ({ startsAt: s.startsAt, time: minuteTime(kabulPosition(new Date(s.startsAt)).minute) }));
  }
}

function minuteTime(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}
