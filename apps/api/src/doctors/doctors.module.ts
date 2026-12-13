import { Module } from "@nestjs/common";
import { AppointmentsModule } from "../appointments/appointments.module";
import { CmsModule } from "../cms/cms.module";
import { PublicModule } from "../public/public.module";
import { DoctorsController, PublicDoctorsController } from "./doctors.controller";
import { DoctorsService } from "./doctors.service";

@Module({
  imports: [AppointmentsModule, CmsModule, PublicModule],
  controllers: [DoctorsController, PublicDoctorsController],
  providers: [DoctorsService],
})
export class DoctorsModule {}
