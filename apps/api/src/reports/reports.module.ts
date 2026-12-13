import { Global, Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { DashboardService } from "./dashboard.service";
import { ExportsService } from "./exports.service";
import { PdfRenderer } from "./pdf-renderer.service";
import { ReportsController } from "./reports.controller";
import { ReportsService } from "./reports.service";

/** Global so the prescription and receipt endpoints can render PDFs with the same renderer. */
@Global()
@Module({
  imports: [AuthModule],
  controllers: [ReportsController],
  providers: [ReportsService, DashboardService, ExportsService, PdfRenderer],
  exports: [PdfRenderer],
})
export class ReportsModule {}
