import { Throttle } from "@nestjs/throttler";
import { SkipAudit } from "../audit/audit.interceptor";
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, StreamableFile } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import {
  PERMISSIONS,
  medicalNoteSchema,
  medicalRecordSchema,
  medicalRevisionQuerySchema,
  medicineQuerySchema,
  medicineSchema,
  prescriptionSchema,
  updateMedicalRecordSchema,
  updateMedicineSchema,
  updatePrescriptionSchema,
  updateVisitSchema,
  visitListQuerySchema,
  vitalsSchema,
} from "@arya-hms/shared";
import { CurrentUser, RequirePermissions } from "../common/decorators";
import type { AuthUser } from "../auth/auth.types";
import { ActivityService } from "../audit/activity.service";
import { PdfRenderer } from "../reports/pdf-renderer.service";
import { MedicalService } from "./medical.service";

class MedicineQueryDto extends createZodDto(medicineQuerySchema) {}
class MedicineDto extends createZodDto(medicineSchema) {}
class UpdateMedicineDto extends createZodDto(updateMedicineSchema) {}
class VisitListQueryDto extends createZodDto(visitListQuerySchema) {}
class UpdateVisitDto extends createZodDto(updateVisitSchema) {}
class VitalsDto extends createZodDto(vitalsSchema) {}
class MedicalRecordDto extends createZodDto(medicalRecordSchema) {}
class UpdateMedicalRecordDto extends createZodDto(updateMedicalRecordSchema) {}
class MedicalRevisionQueryDto extends createZodDto(medicalRevisionQuerySchema) {}
class MedicalNoteDto extends createZodDto(medicalNoteSchema) {}
class PrescriptionDto extends createZodDto(prescriptionSchema) {}
class UpdatePrescriptionDto extends createZodDto(updatePrescriptionSchema) {}

@SkipAudit()
@ApiTags("medical")
@Controller("medicines")
export class MedicinesController {
  constructor(private readonly medical: MedicalService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.MEDICAL_READ)
  @ApiOperation({ summary: 'Medicine catalog autocomplete. "tab pan" matches dosage form TAB and names containing "pan".' })
  list(@Query() q: MedicineQueryDto) {
    return this.medical.medicines(q);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.MEDICAL_CREATE)
  create(@Body() body: MedicineDto, @CurrentUser() user: AuthUser) {
    return this.medical.createMedicine(body, user);
  }

  @Patch(":id")
  @RequirePermissions(PERMISSIONS.MEDICAL_UPDATE)
  update(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdateMedicineDto, @CurrentUser() user: AuthUser) {
    return this.medical.updateMedicine(id, body, user);
  }
}

@SkipAudit()
@ApiTags("medical")
@Controller("visits")
export class VisitsController {
  constructor(private readonly medical: MedicalService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.MEDICAL_READ)
  @ApiOperation({ summary: "Visits registered on one day (default today, Kabul time) — the doctor's queue. Doctors limited to own patients see only their own visits." })
  list(@Query() q: VisitListQueryDto, @CurrentUser() user: AuthUser) {
    return this.medical.visits(q, user);
  }

  @Get(":id")
  @RequirePermissions(PERMISSIONS.MEDICAL_READ)
  @ApiOperation({ summary: "One visit with vitals, clinical records and prescriptions. Viewing is written to the audit log." })
  get(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.medical.visit(id, user);
  }

  @Patch(":id")
  @RequirePermissions(PERMISSIONS.MEDICAL_UPDATE)
  update(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdateVisitDto, @CurrentUser() user: AuthUser) {
    return this.medical.updateVisit(id, body, user);
  }

  @Put(":id/vitals")
  @RequirePermissions(PERMISSIONS.MEDICAL_UPDATE)
  @ApiOperation({ summary: "Record or replace the visit's vital signs. Temperature is sent in °C or °F and stored in °C." })
  vitals(@Param("id", ParseUUIDPipe) id: string, @Body() body: VitalsDto, @CurrentUser() user: AuthUser) {
    return this.medical.saveVitals(id, body, user);
  }
}

@SkipAudit()
@ApiTags("medical")
@Controller()
export class MedicalRecordsController {
  constructor(private readonly medical: MedicalService) {}

  @Get("patients/:id/medical")
  @RequirePermissions(PERMISSIONS.MEDICAL_READ)
  @ApiOperation({ summary: "A patient's medical history: visits with vitals, records, prescriptions and notes. Viewing is audited." })
  history(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.medical.history(id, user);
  }

  @Get("patients/:id/medical-revisions")
  @RequirePermissions(PERMISSIONS.MEDICAL_READ)
  @ApiOperation({ summary: "Earlier versions of edited or removed records, prescriptions, vitals and allergies, newest first (at most 200). Viewing is audited." })
  revisions(@Param("id", ParseUUIDPipe) id: string, @Query() q: MedicalRevisionQueryDto, @CurrentUser() user: AuthUser) {
    return this.medical.revisions(id, q.entityId, user);
  }

  @Post("patients/:id/medical-notes")
  @RequirePermissions(PERMISSIONS.MEDICAL_CREATE)
  addNote(@Param("id", ParseUUIDPipe) id: string, @Body() body: MedicalNoteDto, @CurrentUser() user: AuthUser) {
    return this.medical.addNote(id, body, user);
  }

  @Post("medical-records")
  @RequirePermissions(PERMISSIONS.MEDICAL_CREATE)
  @ApiOperation({ summary: "Clinical record with diagnoses and treatments (text is encrypted at rest)." })
  create(@Body() body: MedicalRecordDto, @CurrentUser() user: AuthUser) {
    return this.medical.createRecord(body, user);
  }

  @Patch("medical-records/:id")
  @RequirePermissions(PERMISSIONS.MEDICAL_UPDATE)
  update(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdateMedicalRecordDto, @CurrentUser() user: AuthUser) {
    return this.medical.updateRecord(id, body, user);
  }

  @Delete("medical-records/:id")
  @RequirePermissions(PERMISSIONS.MEDICAL_DELETE)
  remove(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.medical.removeRecord(id, user);
  }
}

@SkipAudit()
@ApiTags("medical")
@Controller("prescriptions")
export class PrescriptionsController {
  constructor(
    private readonly medical: MedicalService,
    private readonly pdf: PdfRenderer,
    private readonly activity: ActivityService,
  ) {}

  @Post()
  @RequirePermissions(PERMISSIONS.MEDICAL_CREATE)
  @ApiOperation({ summary: "Write a prescription for a visit. Every line needs a catalog medicine, frequency and route; a line matching a recorded allergy or a known interaction needs safetyOverrideReason." })
  create(@Body() body: PrescriptionDto, @CurrentUser() user: AuthUser) {
    return this.medical.createPrescription(body, user);
  }

  @Patch(":id")
  @RequirePermissions(PERMISSIONS.MEDICAL_UPDATE)
  update(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdatePrescriptionDto, @CurrentUser() user: AuthUser) {
    return this.medical.updatePrescription(id, body, user);
  }

  @Get(":id/print")
  @RequirePermissions(PERMISSIONS.MEDICAL_READ)
  @ApiOperation({ summary: "Data for the English A4 prescription print (Part G1): letterhead, patient, visit, vitals, items." })
  printView(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.medical.printView(id, user);
  }

  @Get(":id/pdf")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @RequirePermissions(PERMISSIONS.MEDICAL_READ)
  @ApiOperation({ summary: "The printed prescription as a PDF (A4, English), rendered from the same print page." })
  async downloadPdf(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.medical.printView(id, user); // 404 / name check before starting a browser
    const body = await this.pdf.render(`/en/admin/print/prescription/${id}`, user);
    await this.activity.log({ clinicId: user.clinicId, actorId: user.id, action: "prescription.pdf_downloaded", entityType: "prescription", entityId: id });
    return new StreamableFile(body, { type: "application/pdf", disposition: `attachment; filename="prescription-${id.slice(0, 8)}.pdf"` });
  }

  @Post(":id/print")
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.MEDICAL_READ)
  @ApiOperation({ summary: "Record that the prescription was printed (each print and reprint goes to the activity log)." })
  printed(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.medical.markPrinted(id, user);
  }
}
