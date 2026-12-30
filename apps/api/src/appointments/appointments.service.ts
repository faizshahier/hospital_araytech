import { HttpStatus, Injectable } from "@nestjs/common";
import {
  ACTIVE_APPOINTMENT_STATUSES,
  PERMISSIONS,
  canTransition,
  type AppointmentListQuery,
  type AppointmentStatus,
  type AppointmentView,
  type DoctorView,
  type SlotView,
} from "@arya-hms/shared";
import { nextDocumentNumber, type Prisma } from "@arya-hms/db";
import { z } from "zod";
import { changeStatusSchema, createAppointmentSchema, rescheduleAppointmentSchema, timeOffSchema, weeklyScheduleSchema } from "@arya-hms/shared";
import { AppError } from "../common/app-error";
import { ActivityService } from "../audit/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { PrismaService, type ScopedTx } from "../prisma/prisma.service";
import { daySlots, findBlock, type ScheduleBlock } from "./scheduling";

type Tx = ScopedTx;
/** Walk-ins may be booked a little in the past (the patient is already at the desk). */
const PAST_GRACE_MS = 15 * 60_000;
const MAX_RANGE_MS = 93 * 86_400_000;

const appointmentInclude = {
  doctor: { select: { id: true, nameLatin: true, nameLocal: true } },
  services: { take: 1, orderBy: { createdAt: "asc" }, select: { service: { select: { id: true, name: true, nameLocal: true } } } },
  patient: { select: { id: true, patientCode: true, nameLatin: true, nameLocal: true, phone: true } },
  visit: { select: { id: true, visitNo: true } },
  request: { select: { requestNo: true } },
} satisfies Prisma.AppointmentInclude;

type AppointmentRow = Prisma.AppointmentGetPayload<{ include: typeof appointmentInclude }>;

function isOverlapViolation(err: unknown): boolean {
  return err instanceof Error && /appointments_no_overlap|23P01|exclusion constraint/i.test(`${err.message} ${(err as { code?: string }).code ?? ""}`);
}

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  present(a: AppointmentRow): AppointmentView {
    return {
      id: a.id,
      startsAt: a.startsAt.toISOString(),
      endsAt: a.endsAt.toISOString(),
      status: a.status,
      source: a.source,
      reason: a.reason,
      notes: a.notes,
      cancelledReason: a.cancelledReason,
      doctor: { id: a.doctor.id, nameLatin: a.doctor.nameLatin, nameLocal: a.doctor.nameLocal as Record<string, string> },
      service: a.services[0]
        ? { id: a.services[0].service.id, name: a.services[0].service.name, nameLocal: a.services[0].service.nameLocal as Record<string, string | null> }
        : null,
      patient: a.patient,
      visitNo: a.visit?.visitNo ?? null,
      visitId: a.visit?.id ?? null,
      requestNo: a.request?.requestNo ?? null,
    };
  }

  // ───────────── Doctors, schedules, time off ─────────────

  async doctors(): Promise<DoctorView[]> {
    const rows = await this.prisma.db.doctor.findMany({
      where: { isActive: true },
      orderBy: [{ displayOrder: "asc" }, { nameLatin: "asc" }],
      include: { schedules: { orderBy: [{ weekday: "asc" }, { startMinute: "asc" }] }, specialties: { select: { specialtyId: true } } },
    });
    return rows.map((d) => ({
      id: d.id,
      nameLatin: d.nameLatin,
      nameLocal: d.nameLocal as Record<string, string>,
      professionalTitle: d.professionalTitle as Record<string, string>,
      specialtyIds: d.specialties.map((s) => s.specialtyId),
      isActive: d.isActive,
      schedule: d.schedules.map((s) => ({ id: s.id, weekday: s.weekday, startMinute: s.startMinute, endMinute: s.endMinute, slotMinutes: s.slotMinutes, isActive: s.isActive })),
    }));
  }

  /** The doctor record of a signed-in doctor (for "own appointments only"). */
  async ownDoctorId(user: AuthUser): Promise<string | null> {
    const d = await this.prisma.db.doctor.findFirst({ where: { userId: user.id }, select: { id: true } });
    return d?.id ?? null;
  }

  async assertDoctor(doctorId: string, client: Tx | PrismaService["db"] = this.prisma.db) {
    const d = await (client as PrismaService["db"]).doctor.findFirst({ where: { id: doctorId, isActive: true }, select: { id: true } });
    if (!d) throw AppError.validation([{ path: "doctorId", message: "validation.doctor_not_found" }]);
  }

  private async blocks(doctorId: string, client: Tx | PrismaService["db"] = this.prisma.db): Promise<ScheduleBlock[]> {
    return (client as PrismaService["db"]).doctorWeeklySchedule.findMany({
      where: { doctorId },
      select: { weekday: true, startMinute: true, endMinute: true, slotMinutes: true, isActive: true },
    });
  }

  async updateSchedule(doctorId: string, input: z.output<typeof weeklyScheduleSchema>, actor: AuthUser) {
    await this.assertDoctor(doctorId);
    const branch = await this.prisma.db.clinicBranch.findFirst({ where: { isMain: true }, select: { id: true } });
    if (!branch) throw AppError.notFound();
    // Blocks of the same day must not overlap.
    for (const a of input.blocks)
      for (const b of input.blocks)
        if (a !== b && a.weekday === b.weekday && a.startMinute < b.endMinute && b.startMinute < a.endMinute) {
          throw AppError.validation([{ path: "blocks", message: "validation.schedule_overlap" }]);
        }
    await this.prisma.db.$transaction(async (tx) => {
      await tx.doctorWeeklySchedule.deleteMany({ where: { doctorId } });
      if (input.blocks.length) {
        await tx.doctorWeeklySchedule.createMany({
          data: input.blocks.map((b) => ({ ...b, doctorId, branchId: branch.id, createdById: actor.id })) as Prisma.DoctorWeeklyScheduleCreateManyInput[],
        });
      }
    });
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "doctor.schedule_updated", entityType: "doctor", entityId: doctorId });
    return (await this.doctors()).find((d) => d.id === doctorId);
  }

  async timeOff(doctorId: string) {
    const rows = await this.prisma.db.doctorTimeOff.findMany({
      where: { doctorId, endsAt: { gte: new Date(Date.now() - 30 * 86_400_000) } },
      orderBy: { startsAt: "asc" },
    });
    return rows.map((r) => ({ id: r.id, startsAt: r.startsAt.toISOString(), endsAt: r.endsAt.toISOString(), reason: r.reason }));
  }

  async addTimeOff(doctorId: string, input: z.output<typeof timeOffSchema>, actor: AuthUser) {
    await this.assertDoctor(doctorId);
    const row = await this.prisma.db.doctorTimeOff.create({
      data: { doctorId, startsAt: new Date(input.startsAt), endsAt: new Date(input.endsAt), reason: input.reason ?? null, createdById: actor.id } as Prisma.DoctorTimeOffUncheckedCreateInput,
    });
    // Tell the caller which booked appointments fall into the time off, so reception can move them.
    const affected = await this.prisma.db.appointment.count({
      where: { doctorId, status: { in: [...ACTIVE_APPOINTMENT_STATUSES] }, startsAt: { lt: row.endsAt }, endsAt: { gt: row.startsAt } },
    });
    return { id: row.id, affectedAppointments: affected };
  }

  async removeTimeOff(doctorId: string, id: string) {
    const res = await this.prisma.db.doctorTimeOff.deleteMany({ where: { id, doctorId } });
    if (!res.count) throw AppError.notFound();
  }

  /** Length of a service in minutes (null: the doctor's slot length). Throws when the service is unknown or inactive. */
  async serviceLength(serviceId: string | undefined, client: Tx | PrismaService["db"] = this.prisma.db): Promise<number | undefined> {
    if (!serviceId) return undefined;
    const svc = await (client as PrismaService["db"]).service.findFirst({ where: { id: serviceId, isActive: true }, select: { durationMinutes: true } });
    if (!svc) throw AppError.validation([{ path: "serviceId", message: "validation.service_not_found" }]);
    return svc.durationMinutes ?? undefined;
  }

  async slots(doctorId: string, date: string, serviceId?: string): Promise<SlotView[]> {
    await this.assertDoctor(doctorId);
    const length = await this.serviceLength(serviceId);
    const dayStart = new Date(`${date}T00:00:00+04:30`);
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);
    const [blocks, appts, off] = await Promise.all([
      this.blocks(doctorId),
      this.prisma.db.appointment.findMany({
        where: { doctorId, status: { in: [...ACTIVE_APPOINTMENT_STATUSES] }, startsAt: { lt: dayEnd }, endsAt: { gt: dayStart } },
        select: { startsAt: true, endsAt: true },
      }),
      this.prisma.db.doctorTimeOff.findMany({ where: { doctorId, startsAt: { lt: dayEnd }, endsAt: { gt: dayStart } }, select: { startsAt: true, endsAt: true } }),
    ]);
    return daySlots(date, blocks, [...appts, ...off], new Date(), length).map((s) => ({
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      available: s.available,
    }));
  }

  // ───────────── Booking rules ─────────────

  /**
   * Inside a transaction holding the doctor's lock: the time must be in the doctor's weekly hours, outside
   * time off, and free of other active appointments. Returns the end time.
   */
  private async checkTiming(tx: Tx, doctorId: string, startsAt: Date, durationMinutes: number | undefined, excludeId?: string) {
    const blocks = await this.blocks(doctorId, tx);
    const probe = new Date(startsAt.getTime() + 60_000);
    const blockAtStart = findBlock(blocks, startsAt, probe);
    const minutes = durationMinutes ?? blockAtStart?.slotMinutes ?? 20;
    const endsAt = new Date(startsAt.getTime() + minutes * 60_000);

    if (startsAt.getTime() < Date.now() - PAST_GRACE_MS) throw new AppError("APPOINTMENT_IN_PAST", HttpStatus.UNPROCESSABLE_ENTITY);
    if (!findBlock(blocks, startsAt, endsAt)) throw new AppError("OUTSIDE_SCHEDULE", HttpStatus.CONFLICT);

    const off = await tx.doctorTimeOff.findFirst({ where: { doctorId, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } }, select: { id: true } });
    if (off) throw new AppError("DOCTOR_TIME_OFF", HttpStatus.CONFLICT);

    const clash = await tx.appointment.findFirst({
      where: {
        doctorId,
        deletedAt: null,
        status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true, startsAt: true },
    });
    if (clash) throw new AppError("APPOINTMENT_CONFLICT", HttpStatus.CONFLICT, { conflictingAppointmentId: clash.id });
    return endsAt;
  }

  /** Serialize bookings per doctor for the rest of the transaction. */
  private lockDoctor(tx: Tx, doctorId: string) {
    return tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${doctorId})::bigint)`;
  }

  private async scopedFind(id: string, user: AuthUser, kind: "read" | "update") {
    const all = kind === "read" ? PERMISSIONS.APPOINTMENTS_READ : PERMISSIONS.APPOINTMENTS_UPDATE;
    const row = await this.prisma.db.appointment.findUnique({ where: { id }, include: appointmentInclude });
    if (!row) throw AppError.notFound();
    if (!user.permissions.has(all)) {
      const own = await this.ownDoctorId(user);
      if (!own || row.doctorId !== own) throw AppError.notFound();
    }
    return row;
  }

  // ───────────── Appointments ─────────────

  async list(q: AppointmentListQuery, user: AuthUser): Promise<AppointmentView[]> {
    const from = new Date(q.from);
    const to = new Date(q.to);
    if (!(to > from) || to.getTime() - from.getTime() > MAX_RANGE_MS) throw AppError.validation([{ path: "to", message: "validation.range_invalid" }]);
    let doctorId = q.doctorId;
    if (!user.permissions.has(PERMISSIONS.APPOINTMENTS_READ)) {
      const own = await this.ownDoctorId(user);
      if (!own || (doctorId && doctorId !== own)) return [];
      doctorId = own;
    }
    const rows = await this.prisma.db.appointment.findMany({
      where: {
        startsAt: { lt: to },
        endsAt: { gt: from },
        ...(doctorId ? { doctorId } : {}),
        ...(q.patientId ? { patientId: q.patientId } : {}),
        ...(q.status ? { status: q.status } : {}),
      },
      orderBy: { startsAt: "asc" },
      include: appointmentInclude,
      take: 2000,
    });
    return rows.map((r) => this.present(r));
  }

  async get(id: string, user: AuthUser) {
    const row = await this.scopedFind(id, user, "read");
    const history = await this.prisma.db.appointmentStatusHistory.findMany({ where: { appointmentId: id }, orderBy: { changedAt: "asc" } });
    return { ...this.present(row), history: history.map((h) => ({ from: h.fromStatus, to: h.toStatus, reason: h.reason, at: h.changedAt.toISOString() })) };
  }

  /** Book an appointment. `tx` lets the website-request confirmation book inside its own transaction. */
  async create(
    input: z.output<typeof createAppointmentSchema> & { requestId?: string },
    actor: AuthUser,
    tx?: Tx,
  ): Promise<AppointmentView> {
    const run = async (t: Tx) => {
      const patient = await t.patient.findFirst({ where: { id: input.patientId, deletedAt: null }, select: { id: true } });
      if (!patient) throw AppError.validation([{ path: "patientId", message: "validation.patient_not_found" }]);
      await this.assertDoctor(input.doctorId, t);
      await this.lockDoctor(t, input.doctorId);
      const startsAt = new Date(input.startsAt);
      const serviceMinutes = await this.serviceLength(input.serviceId, t);
      const endsAt = await this.checkTiming(t, input.doctorId, startsAt, input.durationMinutes ?? serviceMinutes);
      const branch = await t.clinicBranch.findFirst({ where: { isMain: true }, select: { id: true } });
      const row = await t.appointment.create({
        data: {
          branchId: branch!.id,
          patientId: input.patientId,
          doctorId: input.doctorId,
          startsAt,
          endsAt,
          status: "scheduled",
          source: input.source,
          requestId: input.requestId ?? null,
          reason: input.reason ?? null,
          notes: input.notes ?? null,
          createdById: actor.id,
          statusHistory: { create: { clinicId: actor.clinicId, fromStatus: null, toStatus: "scheduled", changedById: actor.id } },
          ...(input.serviceId ? { services: { create: { clinicId: actor.clinicId, serviceId: input.serviceId } } } : {}),
        } as Prisma.AppointmentUncheckedCreateInput,
        include: appointmentInclude,
      });
      return row;
    };
    try {
      const row = tx ? await run(tx) : await this.prisma.db.$transaction(run);
      await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "appointment.created", entityType: "appointment", entityId: row.id });
      return this.present(row);
    } catch (err) {
      if (isOverlapViolation(err)) throw new AppError("APPOINTMENT_CONFLICT", HttpStatus.CONFLICT);
      throw err;
    }
  }

  async reschedule(id: string, input: z.output<typeof rescheduleAppointmentSchema>, actor: AuthUser): Promise<AppointmentView> {
    const current = await this.scopedFind(id, actor, "update");
    if (current.status !== "scheduled" && current.status !== "confirmed") throw new AppError("INVALID_TRANSITION", HttpStatus.CONFLICT);
    const doctorId = input.doctorId ?? current.doctorId;
    const keepDuration = Math.round((current.endsAt.getTime() - current.startsAt.getTime()) / 60_000);
    try {
      const row = await this.prisma.db.$transaction(async (tx) => {
        await this.assertDoctor(doctorId, tx);
        await this.lockDoctor(tx, doctorId);
        const startsAt = new Date(input.startsAt);
        const endsAt = await this.checkTiming(tx, doctorId, startsAt, input.durationMinutes ?? keepDuration, id);
        return tx.appointment.update({ where: { id }, data: { doctorId, startsAt, endsAt, updatedById: actor.id }, include: appointmentInclude });
      });
      await this.activity.log({
        clinicId: actor.clinicId,
        actorId: actor.id,
        action: "appointment.rescheduled",
        entityType: "appointment",
        entityId: id,
        metadata: { from: current.startsAt.toISOString(), to: row.startsAt.toISOString() },
      });
      return this.present(row);
    } catch (err) {
      if (isOverlapViolation(err)) throw new AppError("APPOINTMENT_CONFLICT", HttpStatus.CONFLICT);
      throw err;
    }
  }

  /** Confirm, check in (registers the visit with its OP number), complete, cancel or mark no-show. */
  async changeStatus(id: string, input: z.output<typeof changeStatusSchema>, actor: AuthUser): Promise<AppointmentView> {
    const current = await this.scopedFind(id, actor, "update");
    const to = input.status as AppointmentStatus;
    if (!canTransition(current.status, to)) throw new AppError("INVALID_TRANSITION", HttpStatus.CONFLICT, { from: current.status, to });

    const row = await this.prisma.db.$transaction(async (tx) => {
      // Re-check inside the transaction (another desk may have changed it a moment ago).
      const res = await tx.appointment.updateMany({
        where: { id, status: current.status },
        data: { status: to, updatedById: actor.id, ...(to === "cancelled" ? { cancelledReason: input.reason ?? null } : {}) },
      });
      if (!res.count) throw new AppError("INVALID_TRANSITION", HttpStatus.CONFLICT);
      await tx.appointmentStatusHistory.create({
        data: { appointmentId: id, fromStatus: current.status, toStatus: to, reason: input.reason ?? null, changedById: actor.id } as Prisma.AppointmentStatusHistoryUncheckedCreateInput,
      });
      if (to === "checked_in") {
        const settings = await tx.clinicSettings.findFirst({ select: { visitNoPrefix: true } });
        const visitNo = await nextDocumentNumber(tx, actor.clinicId, "visit_no", { prefix: settings?.visitNoPrefix });
        await tx.patientVisit.create({
          data: {
            branchId: current.branchId,
            patientId: current.patientId,
            visitNo,
            consultantDoctorId: current.doctorId,
            appointmentId: id,
            status: "open",
            createdById: actor.id,
          } as Prisma.PatientVisitUncheckedCreateInput,
        });
      }
      if (to === "completed") await tx.patientVisit.updateMany({ where: { appointmentId: id }, data: { status: "closed" } });
      return tx.appointment.findUniqueOrThrow({ where: { id }, include: appointmentInclude });
    });
    await this.activity.log({
      clinicId: actor.clinicId,
      actorId: actor.id,
      action: `appointment.${to}`,
      entityType: "appointment",
      entityId: id,
    });
    return this.present(row);
  }
}
