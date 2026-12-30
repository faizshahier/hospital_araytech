import { createHmac } from "node:crypto";
import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import {
  ACTIVE_APPOINTMENT_STATUSES,
  PERMISSIONS,
  fromZonedWallTime,
  gregorianToJalali,
  toZonedWallTime,
  type AppointmentRequestCreated,
  type AppointmentRequestData,
} from "@arya-hms/shared";
import { nextDocumentNumber, type Prisma } from "@arya-hms/db";
import { AppError } from "../common/app-error";
import { env } from "../config/env";
import { PrismaService } from "../prisma/prisma.service";
import { daySlots } from "../appointments/scheduling";
import { NotificationsService } from "../notifications/notifications.service";
import { PublicSiteService } from "./public-site.service";

/** A person needs at least this long to fill in the form; faster submissions are almost always bots. */
export const MIN_FORM_MS = 2500;
const MAX_DAYS_AHEAD = 180;
const DUPLICATE_WINDOW_MS = 10 * 60_000;

@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly site: PublicSiteService,
    private readonly notifications: NotificationsService,
  ) {}

  private hashIp(ip: string | undefined): string | null {
    return ip ? createHmac("sha256", env.JWT_REFRESH_SECRET).update(ip).digest("hex") : null;
  }

  private validateDate(preferredDate: string | undefined, now: Date): Date | null {
    if (!preferredDate) return null;
    const [y, m, d] = preferredDate.split("-").map(Number) as [number, number, number];
    const date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
      throw AppError.validation([{ path: "preferredDate", message: "validation.date_invalid" }]);
    }
    // Compare calendar days in Kabul.
    const today = toZonedWallTime(now);
    const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
    if (date.getTime() < todayUtc) throw AppError.validation([{ path: "preferredDate", message: "validation.date_in_past" }]);
    if (date.getTime() > todayUtc + MAX_DAYS_AHEAD * 86_400_000) {
      throw AppError.validation([{ path: "preferredDate", message: "validation.date_too_far" }]);
    }
    return date;
  }

  async create(input: AppointmentRequestData, ip: string | undefined): Promise<AppointmentRequestCreated> {
    // Honeypot: real visitors never see or fill this field. Pretend success so bots learn nothing.
    if (input.company && input.company.trim() !== "") {
      this.logger.warn("Booking request dropped by honeypot");
      return { requestNo: null, status: "pending" };
    }
    if (input.elapsedMs !== undefined && input.elapsedMs < MIN_FORM_MS) {
      throw new AppError("TOO_FAST", HttpStatus.BAD_REQUEST);
    }

    const now = new Date();
    const preferredDate = this.validateDate(input.preferredDate, now);
    const clinicId = await this.site.enterPublicClinic();
    const db = this.prisma.db;

    // Same phone again within a few minutes (double click, retry): return the existing request.
    await this.checkChoice(input, preferredDate);

    const recent = await db.appointmentRequest.findFirst({
      where: { phone: input.phone, status: "pending", createdAt: { gte: new Date(now.getTime() - DUPLICATE_WINDOW_MS) } },
      orderBy: { createdAt: "desc" },
      select: { requestNo: true },
    });
    if (recent) return { requestNo: recent.requestNo, status: "pending" };

    const today = toZonedWallTime(now);
    const year = gregorianToJalali(today.year, today.month, today.day).jy;
    const requestNo = await nextDocumentNumber(this.prisma.base, clinicId, "appointment_request_no", { year });

    const request = await db.appointmentRequest.create({
      data: {
        requestNo,
        fullName: input.fullName,
        phone: input.phone,
        preferredDate,
        preferredTime: input.preferredTime ?? null,
        reason: input.reason ?? null,
        notes: input.notes ?? null,
        doctorId: input.doctorId ?? null,
        serviceId: input.serviceId ?? null,
        locale: input.locale,
        sourceIpHash: this.hashIp(ip),
      } as Prisma.AppointmentRequestUncheckedCreateInput,
      select: { id: true, requestNo: true },
    });

    await this.notifyReception(clinicId, request.id, request.requestNo);
    return { requestNo: request.requestNo, status: "pending" };
  }

  /**
   * The doctor must be listed on the website and take online bookings; the service must be active (and offered
   * by that doctor). With a doctor, day and time, that time must still be free — it is not held yet: reception
   * confirms the request and books it.
   */
  private async checkChoice(input: AppointmentRequestData, day: Date | null) {
    const db = this.prisma.db;
    if (input.serviceId) {
      const svc = await db.service.findFirst({ where: { id: input.serviceId, isActive: true }, select: { id: true, durationMinutes: true } });
      if (!svc) throw AppError.validation([{ path: "serviceId", message: "validation.service_not_found" }]);
    }
    if (!input.doctorId) return;
    const doctor = await db.doctor.findFirst({
      where: { id: input.doctorId, isActive: true, showOnWebsite: true, onlineBooking: true },
      select: { id: true, services: { select: { serviceId: true } } },
    });
    if (!doctor) throw AppError.validation([{ path: "doctorId", message: "validation.doctor_not_found" }]);
    if (input.serviceId && doctor.services.length && !doctor.services.some((s) => s.serviceId === input.serviceId)) {
      throw AppError.validation([{ path: "serviceId", message: "validation.service_not_offered" }]);
    }
    if (!day || !input.preferredDate || !input.preferredTime) return;

    const [h, m] = input.preferredTime.split(":").map(Number) as [number, number];
    const [y, mo, d] = input.preferredDate.split("-").map(Number) as [number, number, number];
    const startsAt = fromZonedWallTime({ year: y, month: mo, day: d, hour: h, minute: m });
    const dayStart = fromZonedWallTime({ year: y, month: mo, day: d, hour: 0, minute: 0 });
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);
    const length = input.serviceId
      ? ((await db.service.findFirst({ where: { id: input.serviceId }, select: { durationMinutes: true } }))?.durationMinutes ?? undefined)
      : undefined;
    const [blocks, busy, off] = await Promise.all([
      db.doctorWeeklySchedule.findMany({ where: { doctorId: doctor.id }, select: { weekday: true, startMinute: true, endMinute: true, slotMinutes: true, isActive: true } }),
      db.appointment.findMany({
        where: { doctorId: doctor.id, status: { in: [...ACTIVE_APPOINTMENT_STATUSES] }, startsAt: { lt: dayEnd }, endsAt: { gt: dayStart } },
        select: { startsAt: true, endsAt: true },
      }),
      db.doctorTimeOff.findMany({ where: { doctorId: doctor.id, startsAt: { lt: dayEnd }, endsAt: { gt: dayStart } }, select: { startsAt: true, endsAt: true } }),
    ]);
    const slot = daySlots(input.preferredDate, blocks, [...busy, ...off], new Date(), length).find((x) => x.startsAt.getTime() === startsAt.getTime());
    if (!slot?.available) throw new AppError("SLOT_TAKEN", HttpStatus.CONFLICT);
  }

  /** In-app notification for every active staff member who can handle appointments. No SMS/WhatsApp. */
  private async notifyReception(clinicId: string, requestId: string, requestNo: string) {
    await this.notifications.notifyPermission(clinicId, [PERMISSIONS.APPOINTMENTS_CREATE, PERMISSIONS.APPOINTMENTS_UPDATE], {
      type: "appointment_request.created",
      params: { requestNo },
      entityType: "appointment_request",
      entityId: requestId,
    });
  }
}

