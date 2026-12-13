import { Module } from "@nestjs/common";
import { MedicalRecordsController, MedicinesController, PrescriptionsController, VisitsController } from "./medical.controller";
import { PatientsModule } from "../patients/patients.module";
import { MedicalService } from "./medical.service";

@Module({
  imports: [PatientsModule],
  controllers: [MedicinesController, VisitsController, MedicalRecordsController, PrescriptionsController],
  providers: [MedicalService],
})
export class MedicalModule {}
