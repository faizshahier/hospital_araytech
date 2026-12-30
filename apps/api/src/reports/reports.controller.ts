import { Throttle } from "@nestjs/throttler";
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ClsService } from "nestjs-cls";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";
import { PERMISSIONS, exportRequestSchema, localeSchema, reportQuerySchema } from "@arya-hms/shared";
import { CurrentUser, RequireAnyPermission } from "../common/decorators";
import type { AuthUser } from "../auth/auth.types";
import type { AppClsStore } from "../context/cls";
import { DashboardService } from "./dashboard.service";
import { ExportsService } from "./exports.service";
import { ReportsService } from "./reports.service";

class ReportQueryDto extends createZodDto(reportQuerySchema) {}
class ExportDto extends createZodDto(exportRequestSchema) {}
class LocaleQueryDto extends createZodDto(z.object({ locale: localeSchema.optional() })) {}

@ApiTags("reports")
@Controller()
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly dashboard: DashboardService,
    private readonly exports: ExportsService,
    private readonly cls: ClsService<AppClsStore>,
  ) {}

  @Get("dashboard")
  @ApiOperation({ summary: "Home screen numbers. Each card is only computed when your permissions allow it." })
  home(@Query() q: LocaleQueryDto, @CurrentUser() user: AuthUser) {
    return this.dashboard.get(user, q.locale ?? this.cls.get("locale"));
  }

  @Get("reports/run")
  @RequireAnyPermission(PERMISSIONS.REPORTS_FINANCIAL, PERMISSIONS.REPORTS_OPERATIONAL)
  @ApiOperation({ summary: "Build a report for a date range (Kabul days). Months are Solar Hijri in fa/ps." })
  run(@Query() q: ReportQueryDto, @CurrentUser() user: AuthUser) {
    return this.reports.run(q, user, q.locale ?? this.cls.get("locale"));
  }

  @Get("reports/exports")
  @RequireAnyPermission(PERMISSIONS.REPORTS_FINANCIAL, PERMISSIONS.REPORTS_OPERATIONAL)
  list(@CurrentUser() user: AuthUser) {
    return this.exports.list(user);
  }

  @Post("reports/exports")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @RequireAnyPermission(PERMISSIONS.REPORTS_FINANCIAL, PERMISSIONS.REPORTS_OPERATIONAL)
  @ApiOperation({ summary: "Queue a PDF or Excel export. Poll GET /reports/exports/{id} until completed, then download." })
  request(@Body() body: ExportDto, @CurrentUser() user: AuthUser) {
    return this.exports.request(body, user, body.locale ?? this.cls.get("locale"));
  }

  @Get("reports/exports/:id")
  @RequireAnyPermission(PERMISSIONS.REPORTS_FINANCIAL, PERMISSIONS.REPORTS_OPERATIONAL)
  get(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.exports.get(id, user);
  }

  @Get("reports/exports/:id/download")
  @RequireAnyPermission(PERMISSIONS.REPORTS_FINANCIAL, PERMISSIONS.REPORTS_OPERATIONAL)
  @ApiOperation({ summary: "A download link valid for 5 minutes (logged)." })
  download(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.exports.download(id, user);
  }
}
