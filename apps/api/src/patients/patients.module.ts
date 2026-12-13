import { Module } from "@nestjs/common";
import { PatientsController } from "./patients.controller";
import { PatientAccess } from "./patient-access.service";
import { PatientsService } from "./patients.service";

@Module({ controllers: [PatientsController], providers: [PatientsService, PatientAccess], exports: [PatientsService, PatientAccess] })
export class PatientsModule {}
