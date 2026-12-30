import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";
import { APPOINTMENT_REQUEST_STATUS, PERMISSIONS, confirmRequestSchema, paginationQuerySchema, rejectRequestSchema } from "@arya-hms/shared";
import type { Prisma } from "@arya-hms/db";
import { AppError } from "../common/app-error";
import { CurrentUser, RequireAnyPermission, RequirePermissions } from "../common/decorators";
import { Page, skipTake } from "../common/page";
import { ActivityService } from "../audit/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { AppointmentsService } from "../appointments/appointments.service";
import { PatientsService } from "../patients/patients.service";
import { PrismaService } from "../prisma/prisma.service";

class ListRequestsQuery extends createZodDto(
  paginationQuerySchema.extend({ status: z.enum(APPOINTMENT_REQUEST_STATUS).optional() }),
) {}
class ConfirmDto extends createZodDto(confirmRequestSchema) {}
class RejectDto extends createZodDto(rejectRequestSchema) {}

/** Booking requests sent from the public website: reception confirms them (books an appointment) or rejects them. */
@ApiTags("appointment-requests")
@Controller("appointment-requests")
export class AppointmentRequestsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly appointments: AppointmentsService,
    private readonly patients: PatientsService,
    private readonly activity: ActivityService,
  ) {}

  @Get()
  @RequireAnyPermission(PERMISSIONS.APPOINTMENTS_READ, PERMISSIONS.APPOINTMENTS_CREATE)
  @ApiOperation({ summary: "Website booking requests, newest first (filter with status=pending)." })
  async list(@Query() query: ListRequestsQuery) {
    const where: Prisma.AppointmentRequestWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.q
        ? { OR: [{ fullName: { contains: query.q, mode: "insensitive" } }, { phone: { contains: query.q } }, { requestNo: { contains: query.q } }] }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.db.appointmentRequest.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: {
          appointment: { select: { id: true, startsAt: true } },
          doctor: { select: { id: true, nameLatin: true, nameLocal: true } },
          service: { select: { id: true, name: true, nameLocal: true, durationMinutes: true } },
        },
        ...skipTake(query),
      }),
      this.prisma.db.appointmentRequest.count({ where }),
    ]);
    return Page.of(
      rows.map((r) => ({
        id: r.id,
        requestNo: r.requestNo,
        fullName: r.fullName,
        phone: r.phone,
        preferredDate: r.preferredDate ? r.preferredDate.toISOString().slice(0, 10) : null,
        preferredTime: r.preferredTime,
        reason: r.reason,
        notes: r.notes,
        locale: r.locale,
        status: r.status,
        rejectionReason: r.rejectionReason,
        createdAt: r.createdAt.toISOString(),
        appointment: r.appointment ? { id: r.appointment.id, startsAt: r.appointment.startsAt.toISOString() } : null,
        doctor: r.doctor ? { id: r.doctor.id, nameLatin: r.doctor.nameLatin, nameLocal: r.doctor.nameLocal as Record<string, string> } : null,
        service: r.service
          ? { id: r.service.id, name: r.service.name, nameLocal: r.service.nameLocal as Record<string, string | null>, durationMinutes: r.service.durationMinutes }
          : null,
      })),
      total,
      query,
    );
  }

  @Post(":id/confirm")
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.APPOINTMENTS_CREATE)
  @ApiOperation({ summary: "Book the request for an existing patient or a newly registered one (one transaction)." })
  async confirm(@Param("id", ParseUUIDPipe) id: string, @Body() body: ConfirmDto, @CurrentUser() user: AuthUser) {
    if (body.newPatient && !user.permissions.has(PERMISSIONS.PATIENTS_CREATE)) throw AppError.forbidden({ required: [PERMISSIONS.PATIENTS_CREATE] });
    const appointment = await this.prisma.db.$transaction(async (tx) => {
      // Claim the request first: a second click or a second receptionist gets "already handled".
      const claimed = await tx.appointmentRequest.updateMany({
        where: { id, status: "pending" },
        data: { status: "confirmed", handledById: user.id, handledAt: new Date() },
      });
      if (!claimed.count) throw new AppError("REQUEST_ALREADY_HANDLED", HttpStatus.CONFLICT);
      const patientId = body.patientId ?? (await this.patients.create(body.newPatient!, user, tx)).id;
      return this.appointments.create(
        { patientId, doctorId: body.doctorId, serviceId: body.serviceId, startsAt: body.startsAt, durationMinutes: body.durationMinutes, source: "website", requestId: id },
        user,
        tx,
      );
    });
    await this.activity.log({ clinicId: user.clinicId, actorId: user.id, action: "appointment_request.confirmed", entityType: "appointment_request", entityId: id });
    return appointment;
  }

  @Post(":id/reject")
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.APPOINTMENTS_CREATE)
  async reject(@Param("id", ParseUUIDPipe) id: string, @Body() body: RejectDto, @CurrentUser() user: AuthUser) {
    const res = await this.prisma.db.appointmentRequest.updateMany({
      where: { id, status: "pending" },
      data: { status: "rejected", rejectionReason: body.reason, handledById: user.id, handledAt: new Date() },
    });
    if (!res.count) {
      const exists = await this.prisma.db.appointmentRequest.findUnique({ where: { id }, select: { id: true } });
      throw exists ? new AppError("REQUEST_ALREADY_HANDLED", HttpStatus.CONFLICT) : AppError.notFound();
    }
    await this.activity.log({ clinicId: user.clinicId, actorId: user.id, action: "appointment_request.rejected", entityType: "appointment_request", entityId: id });
    return { rejected: true };
  }
}
