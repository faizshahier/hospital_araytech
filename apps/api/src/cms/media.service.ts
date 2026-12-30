import { randomUUID } from "node:crypto";
import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import sharp from "sharp";
import type { CmsMedia, CropInput, LocalizedText, UpdateMediaInput } from "@arya-hms/shared";
import type { Prisma } from "@arya-hms/db";
import { AppError } from "../common/app-error";
import { ActivityService } from "../audit/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { StorageService } from "../storage/storage.service";
import { mediaUrl } from "./cms-document.service";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** Longest side of the stored original (re-crops start from this). */
const ORIGINAL_MAX = 3200;
/** Longest side of the image the website uses. */
const MASTER_MAX = 2400;
const THUMB_WIDTH = 640;

/** Detect the real file type from its first bytes (never trust the file name or browser-sent type). */
export function sniffImageType(buf: Buffer): "jpeg" | "png" | "webp" | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "webp";
  return null;
}

/** Layout of MediaAsset.variants for website images. */
interface Variants {
  version: number;
  original: string;
  master: string;
  thumb: string;
  originalWidth: number;
  originalHeight: number;
  crop: CropInput | null;
}

const asVariants = (v: unknown): Variants => v as Variants;

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly activity: ActivityService,
  ) {}

  present(row: {
    id: string;
    storageKey: string;
    width: number | null;
    height: number | null;
    sizeBytes: number;
    altText: unknown;
    variants: unknown;
    createdAt: Date;
  }): CmsMedia {
    const v = asVariants(row.variants);
    return {
      id: row.id,
      url: mediaUrl(row.storageKey),
      thumbUrl: mediaUrl(v.thumb ?? row.storageKey),
      width: row.width,
      height: row.height,
      originalWidth: v.originalWidth ?? row.width,
      originalHeight: v.originalHeight ?? row.height,
      sizeBytes: row.sizeBytes,
      altText: (row.altText ?? {}) as LocalizedText,
      crop: v.crop ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async list(): Promise<CmsMedia[]> {
    const rows = await this.prisma.db.mediaAsset.findMany({ where: { isPrivate: false }, orderBy: { createdAt: "desc" }, take: 500 });
    return rows.map((r) => this.present(r));
  }

  /** Build the website image (+ thumbnail) from the stored original, optionally cropped. */
  private async renderVersions(original: Buffer, crop: CropInput | null) {
    let pipeline = sharp(original);
    if (crop) {
      const meta = await sharp(original).metadata();
      const w = meta.width ?? 0;
      const h = meta.height ?? 0;
      if (crop.x + crop.width > w || crop.y + crop.height > h) {
        throw AppError.validation([{ path: "crop", message: "validation.crop_outside_image" }]);
      }
      pipeline = pipeline.extract({ left: crop.x, top: crop.y, width: crop.width, height: crop.height });
    }
    const master = await pipeline
      .resize({ width: MASTER_MAX, height: MASTER_MAX, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    const thumb = await sharp(master.data).resize({ width: THUMB_WIDTH, withoutEnlargement: true }).webp({ quality: 75 }).toBuffer();
    return { master, thumb };
  }

  async upload(
    file: { buffer: Buffer; size: number } | undefined,
    input: { altText?: LocalizedText; crop?: CropInput | null },
    actor: AuthUser,
  ): Promise<CmsMedia> {
    if (!file?.buffer?.length) throw AppError.validation([{ path: "file", message: "validation.required" }]);
    if (file.size > MAX_UPLOAD_BYTES) throw AppError.validation([{ path: "file", message: "validation.file_too_large" }]);
    if (!sniffImageType(file.buffer)) throw AppError.validation([{ path: "file", message: "validation.file_type" }]);

    // Re-encode: auto-rotate from EXIF, then drop all metadata (camera, GPS location…) by not copying it.
    let original: { data: Buffer; info: sharp.OutputInfo };
    try {
      original = await sharp(file.buffer, { limitInputPixels: 50_000_000 })
        .rotate()
        .resize({ width: ORIGINAL_MAX, height: ORIGINAL_MAX, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 90 })
        .toBuffer({ resolveWithObject: true });
    } catch {
      throw AppError.validation([{ path: "file", message: "validation.file_type" }]);
    }

    const id = randomUUID();
    const prefix = `public/${actor.clinicId}/${id}`;
    const crop = input.crop ?? null;
    const { master, thumb } = await this.renderVersions(original.data, crop);
    const keys = { original: `${prefix}/original.webp`, master: `${prefix}/v1.webp`, thumb: `${prefix}/v1-thumb.webp` };
    await Promise.all([
      this.storage.put(keys.original, original.data, "image/webp"),
      this.storage.put(keys.master, master.data, "image/webp"),
      this.storage.put(keys.thumb, thumb, "image/webp"),
    ]);

    const variants: Variants = {
      version: 1,
      ...keys,
      originalWidth: original.info.width,
      originalHeight: original.info.height,
      crop,
    };
    const row = await this.prisma.db.mediaAsset.create({
      data: {
        id,
        storageKey: keys.master,
        mimeType: "image/webp",
        sizeBytes: master.data.length,
        width: master.info.width,
        height: master.info.height,
        variants: variants as unknown as Prisma.InputJsonValue,
        altText: (input.altText ?? {}) as Prisma.InputJsonValue,
        isPrivate: false,
        createdById: actor.id,
      } as Prisma.MediaAssetUncheckedCreateInput,
    });
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "media.uploaded", entityType: "media", entityId: id });
    return this.present(row);
  }

  async update(id: string, input: UpdateMediaInput, actor: AuthUser): Promise<CmsMedia> {
    const row = await this.prisma.db.mediaAsset.findUnique({ where: { id } });
    if (!row || row.isPrivate) throw AppError.notFound();
    const data: Prisma.MediaAssetUpdateInput = { updatedById: actor.id };
    if (input.altText) data.altText = input.altText as Prisma.InputJsonValue;

    if (input.crop !== undefined) {
      // New version keys, so browsers and CDNs never show the old crop from cache.
      const v = asVariants(row.variants);
      const original = await this.storage.getBuffer(v.original);
      const { master, thumb } = await this.renderVersions(original, input.crop);
      const version = (v.version ?? 1) + 1;
      const prefix = v.original.replace(/\/original\.webp$/, "");
      const keys = { master: `${prefix}/v${version}.webp`, thumb: `${prefix}/v${version}-thumb.webp` };
      await Promise.all([this.storage.put(keys.master, master.data, "image/webp"), this.storage.put(keys.thumb, thumb, "image/webp")]);
      data.storageKey = keys.master;
      data.width = master.info.width;
      data.height = master.info.height;
      data.sizeBytes = master.data.length;
      data.variants = { ...v, ...keys, version, crop: input.crop } as unknown as Prisma.InputJsonValue;
    }
    const updated = await this.prisma.db.mediaAsset.update({ where: { id }, data });
    return this.present(updated);
  }

  /** Soft delete; refused while the draft website still uses the image. */
  async remove(id: string, usedBy: string[], actor: AuthUser): Promise<void> {
    if (usedBy.length) throw AppError.conflict([{ path: "id", message: "validation.media_in_use", usedBy }]);
    const count = await this.prisma.db.mediaAsset.updateMany({
      where: { id, deletedAt: null, isPrivate: false },
      data: { deletedAt: new Date(), updatedById: actor.id },
    });
    if (!count.count) throw AppError.notFound();
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "media.deleted", entityType: "media", entityId: id });
  }

  /** The uncropped original, for the crop editor (CMS editors only). */
  async openOriginal(id: string) {
    const row = await this.prisma.db.mediaAsset.findUnique({ where: { id }, select: { variants: true, isPrivate: true } });
    if (!row || row.isPrivate) throw AppError.notFound();
    return this.storage.get(asVariants(row.variants).original);
  }

  /** For GET /public/media/*: only files of live, public media assets. */
  async openPublic(key: string) {
    const id = key.split("/")[2];
    if (!/^public\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/v\d+(-thumb)?\.webp$/.test(key) || !id) throw AppError.notFound();
    const row = await this.prisma.base.mediaAsset.findFirst({
      where: { id, isPrivate: false, deletedAt: null },
      select: { id: true },
    });
    if (!row) throw AppError.notFound();
    try {
      return await this.storage.get(key);
    } catch (err) {
      this.logger.warn(`Media file missing in storage: ${key} (${(err as Error).name})`);
      throw new AppError("NOT_FOUND", HttpStatus.NOT_FOUND);
    }
  }
}

