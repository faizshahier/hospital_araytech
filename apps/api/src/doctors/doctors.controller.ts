import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Post, Put, Query, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBody, ApiConsumes, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import {
  PERMISSIONS,
  cropSchema,
  doctorInputSchema,
  doctorListQuerySchema,
  isLocale,
  localizedTextSchema,
  publicSlotsQuerySchema,
  slotsQuerySchema,
  specialtyInputSchema,
  timeOffSchema,
  weeklyScheduleSchema,
  type Locale,
} from "@arya-hms/shared";
import { AppError } from "../common/app-error";
import { CurrentUser, Public, RequireAnyPermission, RequirePermissions } from "../common/decorators";
import type { AuthUser } from "../auth/auth.types";
import { READ_ANY } from "../appointments/appointments.controller";
import { AppointmentsService } from "../appointments/appointments.service";
import { parseJsonField } from "../cms/cms.controller";
import { MAX_UPLOAD_BYTES, MediaService } from "../cms/media.service";
import { DoctorsService } from "./doctors.service";

class DoctorDto extends createZodDto(doctorInputSchema) {}
class DoctorListDto extends createZodDto(doctorListQuerySchema) {}
class SpecialtyDto extends createZodDto(specialtyInputSchema) {}
class SlotsQueryDto extends createZodDto(slotsQuerySchema) {}
class PublicSlotsDto extends createZodDto(publicSlotsQuerySchema) {}
class ScheduleDto extends createZodDto(weeklyScheduleSchema) {}
class TimeOffDto extends createZodDto(timeOffSchema) {}

/** Who may see doctors: anyone working with appointments, plus doctor managers. */
const READERS = [...READ_ANY, PERMISSIONS.APPOINTMENTS_CREATE, PERMISSIONS.DOCTORS_MANAGE] as const;
/** Working hours and time off: reception (appointments.update) or doctor managers. */
const SCHEDULERS = [PERMISSIONS.APPOINTMENTS_UPDATE, PERMISSIONS.DOCTORS_MANAGE] as const;

@ApiTags("doctors")
@Controller("doctors")
export class DoctorsController {
  constructor(
    private readonly doctors: DoctorsService,
    private readonly appointments: AppointmentsService,
    private readonly media: MediaService,
  ) {}

  @Get()
  @RequireAnyPermission(...READERS)
  @ApiOperation({ summary: "Active doctors with their weekly hours (for calendars and pickers)." })
  active() {
    return this.appointments.doctors();
  }

  @Get("search")
  @RequireAnyPermission(...READERS)
  @ApiOperation({ summary: "Doctors list: search by name/phone, filter by specialty and status, paged, with today's availability." })
  search(@Query() query: DoctorListDto) {
    return this.doctors.list(query);
  }

  @Get("slots")
  @RequireAnyPermission(...READERS)
  @ApiOperation({ summary: "Slots of one day (Kabul date) for a doctor, marked free or taken; with serviceId the whole service must fit." })
  slots(@Query() query: SlotsQueryDto) {
    return this.appointments.slots(query.doctorId, query.date, query.serviceId);
  }

  @Get("specialties")
  @RequireAnyPermission(...READERS)
  specialties() {
    return this.doctors.specialties();
  }

  @Post("specialties")
  @RequirePermissions(PERMISSIONS.DOCTORS_MANAGE)
  createSpecialty(@Body() body: SpecialtyDto, @CurrentUser() user: AuthUser) {
    return this.doctors.createSpecialty(body, user);
  }

  @Put("specialties/:id")
  @RequirePermissions(PERMISSIONS.DOCTORS_MANAGE)
  updateSpecialty(@Param("id", ParseUUIDPipe) id: string, @Body() body: SpecialtyDto, @CurrentUser() user: AuthUser) {
    return this.doctors.updateSpecialty(id, body, user);
  }

  @Delete("specialties/:id")
  @RequirePermissions(PERMISSIONS.DOCTORS_MANAGE)
  removeSpecialty(@Param("id", ParseUUIDPipe) id: string) {
    return this.doctors.removeSpecialty(id);
  }

  @Get("users")
  @RequirePermissions(PERMISSIONS.DOCTORS_MANAGE)
  @ApiOperation({ summary: "Staff accounts a doctor can be linked to." })
  users() {
    return this.doctors.linkableUsers();
  }

  @Post("photos")
  @RequirePermissions(PERMISSIONS.DOCTORS_MANAGE)
  @ApiConsumes("multipart/form-data")
  @ApiBody({ schema: { type: "object", properties: { file: { type: "string", format: "binary" }, altText: { type: "string" }, crop: { type: "string" } }, required: ["file"] } })
  @ApiOperation({ summary: "Upload a doctor photo (JPEG/PNG/WebP ≤10 MB). Stored as WebP, location data removed." })
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  uploadPhoto(@UploadedFile() file: { buffer: Buffer; size: number } | undefined, @Body() body: { altText?: string; crop?: string }, @CurrentUser() user: AuthUser) {
    const altText = parseJsonField(body.altText, localizedTextSchema, "altText");
    const crop = parseJsonField(body.crop, cropSchema, "crop");
    return this.media.upload(file, { altText, crop }, user);
  }

  @Get(":id")
  @RequireAnyPermission(...READERS)
  @ApiOperation({ summary: "Full doctor profile: contact, texts, specialties, services and prices, hours, history counts." })
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.doctors.get(id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.DOCTORS_MANAGE)
  create(@Body() body: DoctorDto, @CurrentUser() user: AuthUser) {
    return this.doctors.create(body, user);
  }

  @Put(":id")
  @RequirePermissions(PERMISSIONS.DOCTORS_MANAGE)
  @ApiOperation({ summary: "Replace a doctor's profile, specialties and services." })
  update(@Param("id", ParseUUIDPipe) id: string, @Body() body: DoctorDto, @CurrentUser() user: AuthUser) {
    return this.doctors.update(id, body, user);
  }

  @Delete(":id")
  @RequirePermissions(PERMISSIONS.DOCTORS_MANAGE)
  @ApiOperation({ summary: "Delete a doctor without history, or archive one with appointments, visits or prescriptions." })
  remove(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.doctors.remove(id, user);
  }

  @Put(":id/schedule")
  @RequireAnyPermission(...SCHEDULERS)
  @ApiOperation({ summary: "Replace the weekly schedule (minutes after midnight, Kabul time)." })
  async updateSchedule(@Param("id", ParseUUIDPipe) id: string, @Body() body: ScheduleDto, @CurrentUser() user: AuthUser) {
    const res = await this.appointments.updateSchedule(id, body, user);
    await this.doctors.refreshWebsite(user.clinicId);
    return res;
  }

  @Get(":id/time-off")
  @RequireAnyPermission(...READERS)
  timeOff(@Param("id", ParseUUIDPipe) id: string) {
    return this.appointments.timeOff(id);
  }

  @Post(":id/time-off")
  @RequireAnyPermission(...SCHEDULERS)
  addTimeOff(@Param("id", ParseUUIDPipe) id: string, @Body() body: TimeOffDto, @CurrentUser() user: AuthUser) {
    return this.appointments.addTimeOff(id, body, user);
  }

  @Delete(":id/time-off/:timeOffId")
  @RequireAnyPermission(...SCHEDULERS)
  async removeTimeOff(@Param("id", ParseUUIDPipe) id: string, @Param("timeOffId", ParseUUIDPipe) timeOffId: string) {
    await this.appointments.removeTimeOff(id, timeOffId);
    return { deleted: true };
  }
}

function localeOf(value: string): Locale {
  if (!isLocale(value)) throw AppError.validation([{ path: "locale", message: "validation.invalid" }]);
  return value;
}

/** Doctors on the public website (only those marked "show on website"; no phone or address). */
@ApiTags("public")
@Public()
@Controller("public/doctors")
export class PublicDoctorsController {
  constructor(private readonly doctors: DoctorsService) {}

  @Get()
  @Header("Cache-Control", "public, max-age=60, stale-while-revalidate=300")
  @ApiQuery({ name: "locale", enum: ["fa", "ps", "en"] })
  list(@Query("locale") locale: string) {
    return this.doctors.publicList(localeOf(locale));
  }

  @Get(":id/slots")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Free start times of one day (Kabul) for the booking form." })
  slots(@Param("id", ParseUUIDPipe) id: string, @Query() query: PublicSlotsDto) {
    return this.doctors.publicSlots(id, query.date, query.serviceId);
  }

  @Get(":slug")
  @Header("Cache-Control", "public, max-age=60, stale-while-revalidate=300")
  @ApiQuery({ name: "locale", enum: ["fa", "ps", "en"] })
  get(@Param("slug") slug: string, @Query("locale") locale: string) {
    return this.doctors.publicGet(slug.toLowerCase().slice(0, 80), localeOf(locale));
  }
}
