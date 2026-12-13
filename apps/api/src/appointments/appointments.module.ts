import { Module } from "@nestjs/common";
import { PatientsModule } from "../patients/patients.module";
import { AppointmentRequestsController } from "../appointment-requests/appointment-requests.controller";
import { AppointmentsController } from "./appointments.controller";
import { AppointmentsService } from "./appointments.service";

@Module({
  imports: [PatientsModule],
  controllers: [AppointmentsController, AppointmentRequestsController],
  providers: [AppointmentsService],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
