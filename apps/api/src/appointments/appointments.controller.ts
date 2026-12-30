import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import {
  PERMISSIONS,
  appointmentListQuerySchema,
  changeStatusSchema,
  createAppointmentSchema,
  rescheduleAppointmentSchema,
} from "@arya-hms/shared";
import { CurrentUser, RequireAnyPermission, RequirePermissions } from "../common/decorators";
import type { AuthUser } from "../auth/auth.types";
import { AppointmentsService } from "./appointments.service";

class ListQueryDto extends createZodDto(appointmentListQuerySchema) {}
class CreateDto extends createZodDto(createAppointmentSchema) {}
class RescheduleDto extends createZodDto(rescheduleAppointmentSchema) {}
class StatusDto extends createZodDto(changeStatusSchema) {}

export const READ_ANY = [PERMISSIONS.APPOINTMENTS_READ, PERMISSIONS.APPOINTMENTS_READ_OWN] as const;
const UPDATE_ANY = [PERMISSIONS.APPOINTMENTS_UPDATE, PERMISSIONS.APPOINTMENTS_UPDATE_OWN] as const;

@ApiTags("appointments")
@Controller("appointments")
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  @RequireAnyPermission(...READ_ANY)
  @ApiOperation({ summary: "Appointments in a time range (doctors with read_own see only their own)." })
  list(@Query() query: ListQueryDto, @CurrentUser() user: AuthUser) {
    return this.appointments.list(query, user);
  }

  @Get(":id")
  @RequireAnyPermission(...READ_ANY)
  get(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.appointments.get(id, user);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.APPOINTMENTS_CREATE)
  @ApiOperation({ summary: "Book: checks the doctor's hours, time off and double booking in one transaction." })
  create(@Body() body: CreateDto, @CurrentUser() user: AuthUser) {
    return this.appointments.create(body, user);
  }

  @Patch(":id/reschedule")
  @RequireAnyPermission(...UPDATE_ANY)
  reschedule(@Param("id", ParseUUIDPipe) id: string, @Body() body: RescheduleDto, @CurrentUser() user: AuthUser) {
    return this.appointments.reschedule(id, body, user);
  }

  @Post(":id/status")
  @HttpCode(200)
  @RequireAnyPermission(...UPDATE_ANY)
  @ApiOperation({ summary: "confirmed | checked_in (opens the visit) | completed | cancelled (reason) | no_show." })
  changeStatus(@Param("id", ParseUUIDPipe) id: string, @Body() body: StatusDto, @CurrentUser() user: AuthUser) {
    return this.appointments.changeStatus(id, body, user);
  }
}
