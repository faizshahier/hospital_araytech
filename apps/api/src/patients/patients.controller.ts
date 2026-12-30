import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";
import {
  DOCUMENT_KINDS,
  PERMISSIONS,
  createPatientSchema,
  patientAllergySchema,
  patientContactSchema,
  patientListQuerySchema,
  updatePatientSchema,
} from "@arya-hms/shared";
import { AppError } from "../common/app-error";
import { CurrentUser, RequireAnyPermission, RequirePermissions } from "../common/decorators";
import type { AuthUser } from "../auth/auth.types";
import { PatientAccess } from "./patient-access.service";
import { MAX_DOCUMENT_BYTES, PatientsService } from "./patients.service";

class CreatePatientDto extends createZodDto(createPatientSchema) {}
class UpdatePatientDto extends createZodDto(updatePatientSchema) {}
class PatientListQueryDto extends createZodDto(patientListQuerySchema) {}
class ContactDto extends createZodDto(patientContactSchema) {}
class AllergyDto extends createZodDto(patientAllergySchema) {}

const documentMetaSchema = z.object({
  kind: z.enum(DOCUMENT_KINDS).default("other"),
  title: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => v || null),
});

@ApiTags("patients")
@Controller("patients")
export class PatientsController {
  constructor(
    private readonly patients: PatientsService,
    private readonly access: PatientAccess,
  ) {}

  @Get()
  @RequireAnyPermission(PERMISSIONS.PATIENTS_READ, PERMISSIONS.PATIENTS_READ_OWN)
  @ApiOperation({ summary: "Search patients by name (Latin or Dari/Pashto), phone or patient code; filter and paginate." })
  async list(@Query() query: PatientListQueryDto, @CurrentUser() user: AuthUser) {
    return this.patients.list(query, await this.access.patientFilter(user));
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PATIENTS_CREATE)
  @ApiOperation({ summary: "Register a patient (patient code is assigned automatically)." })
  create(@Body() body: CreatePatientDto, @CurrentUser() user: AuthUser) {
    return this.patients.create(body, user);
  }

  @Get(":id")
  @RequireAnyPermission(PERMISSIONS.PATIENTS_READ, PERMISSIONS.PATIENTS_READ_OWN)
  async get(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.access.assertPatient(user, id);
    return this.patients.get(id, user);
  }

  @Patch(":id")
  @RequirePermissions(PERMISSIONS.PATIENTS_UPDATE)
  async update(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdatePatientDto, @CurrentUser() user: AuthUser) {
    await this.access.assertPatient(user, id);
    return this.patients.update(id, body, user, user);
  }

  @Delete(":id")
  @RequirePermissions(PERMISSIONS.PATIENTS_DELETE)
  @ApiOperation({ summary: "Soft-delete a patient (kept in the database, hidden everywhere)." })
  async remove(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.patients.remove(id, user);
    return { deleted: true };
  }

  @Post(":id/contacts")
  @RequirePermissions(PERMISSIONS.PATIENTS_UPDATE)
  async addContact(@Param("id", ParseUUIDPipe) id: string, @Body() body: ContactDto, @CurrentUser() user: AuthUser) {
    await this.access.assertPatient(user, id);
    return this.patients.addContact(id, body, user);
  }

  @Delete(":id/contacts/:contactId")
  @RequirePermissions(PERMISSIONS.PATIENTS_UPDATE)
  async removeContact(@Param("id", ParseUUIDPipe) id: string, @Param("contactId", ParseUUIDPipe) contactId: string, @CurrentUser() user: AuthUser) {
    await this.access.assertPatient(user, id);
    await this.patients.removeContact(id, contactId);
    return { deleted: true };
  }

  @Post(":id/allergies")
  @RequirePermissions(PERMISSIONS.PATIENTS_UPDATE)
  async addAllergy(@Param("id", ParseUUIDPipe) id: string, @Body() body: AllergyDto, @CurrentUser() user: AuthUser) {
    await this.access.assertPatient(user, id);
    return this.patients.addAllergy(id, body, user);
  }

  @Delete(":id/allergies/:allergyId")
  @RequirePermissions(PERMISSIONS.PATIENTS_UPDATE)
  async removeAllergy(@Param("id", ParseUUIDPipe) id: string, @Param("allergyId", ParseUUIDPipe) allergyId: string, @CurrentUser() user: AuthUser) {
    await this.access.assertPatient(user, id);
    await this.patients.removeAllergy(id, allergyId, user);
    return { deleted: true };
  }

  @Get(":id/visits")
  @RequireAnyPermission(PERMISSIONS.PATIENTS_READ, PERMISSIONS.PATIENTS_READ_OWN)
  async visits(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.access.assertPatient(user, id);
    return this.patients.visits(id);
  }

  @Get(":id/documents")
  @RequireAnyPermission(PERMISSIONS.PATIENTS_READ, PERMISSIONS.PATIENTS_READ_OWN)
  async documents(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.access.assertPatient(user, id);
    return this.patients.documents(id);
  }

  @Post(":id/documents")
  @RequirePermissions(PERMISSIONS.PATIENTS_UPDATE)
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      properties: { file: { type: "string", format: "binary" }, kind: { type: "string", enum: [...DOCUMENT_KINDS] }, title: { type: "string" } },
      required: ["file"],
    },
  })
  @ApiOperation({ summary: "Upload a PDF or image (≤15 MB) to private storage." })
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1 } }))
  async uploadDocument(
    @Param("id", ParseUUIDPipe) id: string,
    @UploadedFile() file: { buffer: Buffer; size: number } | undefined,
    @Body() body: Record<string, unknown>,
    @CurrentUser() user: AuthUser,
  ) {
    const meta = documentMetaSchema.safeParse(body);
    if (!meta.success) throw AppError.validation([{ path: "kind", message: "validation.invalid" }]);
    await this.access.assertPatient(user, id);
    return this.patients.uploadDocument(id, file, meta.data, user);
  }

  @Get(":id/documents/:documentId/url")
  @RequireAnyPermission(PERMISSIONS.PATIENTS_READ, PERMISSIONS.PATIENTS_READ_OWN)
  @ApiOperation({ summary: "Short-lived (5 min) signed download link; each view is logged." })
  async documentUrl(@Param("id", ParseUUIDPipe) id: string, @Param("documentId", ParseUUIDPipe) documentId: string, @CurrentUser() user: AuthUser) {
    await this.access.assertPatient(user, id);
    return this.patients.documentUrl(id, documentId, user);
  }

  @Delete(":id/documents/:documentId")
  @RequirePermissions(PERMISSIONS.PATIENTS_UPDATE)
  async removeDocument(@Param("id", ParseUUIDPipe) id: string, @Param("documentId", ParseUUIDPipe) documentId: string, @CurrentUser() user: AuthUser) {
    await this.access.assertPatient(user, id);
    await this.patients.removeDocument(id, documentId, user);
    return { deleted: true };
  }
}
