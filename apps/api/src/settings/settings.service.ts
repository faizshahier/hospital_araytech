import { Injectable } from "@nestjs/common";
import { clinicSettingsSchema, letterheadSchema, type ClinicSettingsView } from "@arya-hms/shared";
import { z } from "zod";
import { AppError } from "../common/app-error";
import type { AuthUser } from "../auth/auth.types";
import { mediaUrl } from "../cms/cms-document.service";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(user: AuthUser): Promise<ClinicSettingsView> {
    const [clinic, s] = await Promise.all([
      this.prisma.base.clinic.findUniqueOrThrow({ where: { id: user.clinicId }, select: { name: true, currency: true, timeZone: true } }),
      this.prisma.db.clinicSettings.findFirst(),
    ]);
    const parsed = letterheadSchema.safeParse({ ...((s?.letterhead as object | null) ?? {}) });
    const letterhead = parsed.success ? parsed.data : letterheadSchema.parse({});
    let logoUrl: string | null = null;
    if (letterhead.logoMediaId) {
      const m = await this.prisma.db.mediaAsset.findUnique({ where: { id: letterhead.logoMediaId }, select: { storageKey: true } });
      logoUrl = m ? mediaUrl(m.storageKey) : null;
    }
    return {
      clinicName: clinic.name,
      currency: clinic.currency,
      timeZone: clinic.timeZone,
      temperatureUnit: s?.temperatureUnit ?? "F",
      defaultDigitStyle: s?.defaultDigitStyle ?? "persian",
      patientCodePrefix: s?.patientCodePrefix ?? "P",
      visitNoPrefix: s?.visitNoPrefix ?? "OP",
      receiptPrefix: s?.receiptPrefix ?? "R",
      letterhead,
      logoUrl,
    };
  }

  async update(input: z.output<typeof clinicSettingsSchema>, user: AuthUser): Promise<ClinicSettingsView> {
    if (input.letterhead.logoMediaId) {
      const m = await this.prisma.db.mediaAsset.findUnique({ where: { id: input.letterhead.logoMediaId }, select: { id: true } });
      if (!m) throw AppError.validation([{ path: "letterhead.logoMediaId", message: "validation.media_not_found" }]);
    }
    const data = {
      temperatureUnit: input.temperatureUnit,
      defaultDigitStyle: input.defaultDigitStyle,
      patientCodePrefix: input.patientCodePrefix,
      visitNoPrefix: input.visitNoPrefix,
      receiptPrefix: input.receiptPrefix,
      letterhead: input.letterhead,
      updatedById: user.id,
    };
    await this.prisma.base.$transaction([
      this.prisma.base.clinic.update({ where: { id: user.clinicId }, data: { name: input.clinicName } }),
      this.prisma.base.clinicSettings.upsert({ where: { clinicId: user.clinicId }, update: data, create: { ...data, clinicId: user.clinicId } }),
    ]);
    return this.get(user);
  }
}
