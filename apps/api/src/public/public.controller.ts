import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req, Res } from "@nestjs/common";

import { ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import { SkipThrottle, Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { createZodDto } from "nestjs-zod";
import { appointmentRequestSchema, isLocale, type PublicSite } from "@arya-hms/shared";
import { Public } from "../common/decorators";
import { AppError } from "../common/app-error";
import { env } from "../config/env";
import { MediaService } from "../cms/media.service";
import { BookingService } from "./booking.service";
import { PublicSiteService } from "./public-site.service";

class AppointmentRequestDto extends createZodDto(appointmentRequestSchema) {}

@ApiTags("public")
@Public()
@Controller("public")
export class PublicController {
  constructor(
    private readonly site: PublicSiteService,
    private readonly booking: BookingService,
    private readonly media: MediaService,
  ) {}

  @Get("site")
  @Header("Cache-Control", "public, max-age=60, stale-while-revalidate=300")
  @ApiOperation({ summary: "Published website content for one language (pages, services, credentials, FAQ, settings)." })
  @ApiQuery({ name: "locale", enum: ["fa", "ps", "en"] })
  getSite(@Query("locale") locale: string): Promise<PublicSite> {
    if (!isLocale(locale)) throw AppError.validation([{ path: "locale", message: "validation.invalid" }]);
    return this.site.getSite(locale);
  }

  @Post("appointment-requests")
  @HttpCode(201)
  @Throttle({ default: { limit: env.BOOKING_RATE_LIMIT, ttl: 10 * 60_000 } })
  @ApiOperation({ summary: "Website booking request. Reception confirms or rejects it; no message is sent to the patient." })
  createRequest(@Body() body: AppointmentRequestDto, @Req() req: Request) {
    return this.booking.create(body, req.ip);
  }

  @Get("media/*path")
  @SkipThrottle()
  @ApiOperation({ summary: "Website images (public media library files). Versioned file names, cached for a year." })
  async mediaFile(@Param("path") path: string | string[], @Res() res: Response) {
    const key = Array.isArray(path) ? path.join("/") : path;
    const file = await this.media.openPublic(key);
    res.setHeader("Content-Type", file.contentType ?? "image/webp");
    if (file.length) res.setHeader("Content-Length", String(file.length));
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    file.stream.pipe(res);
  }
}
