import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { createZodDto } from "nestjs-zod";
import {
  PERMISSIONS,
  SITE_SETTING_KEYS,
  credentialInputSchema,
  cropSchema,
  faqInputSchema,
  isLocale,
  localizedTextSchema,
  publishSchema,
  reorderSchema,
  serviceInputSchema,
  updateMediaSchema,
  updateSectionSchema,
  updateSeoSchema,
  type SiteSettingKey,
} from "@arya-hms/shared";
import { AppError } from "../common/app-error";
import { CurrentUser, RequirePermissions } from "../common/decorators";
import type { AuthUser } from "../auth/auth.types";
import { CmsDocumentService } from "./cms-document.service";
import { CmsService } from "./cms.service";
import { MAX_UPLOAD_BYTES, MediaService } from "./media.service";
import { PublishService } from "./publish.service";

class UpdateSectionDto extends createZodDto(updateSectionSchema) {}
class ReorderDto extends createZodDto(reorderSchema) {}
class UpdateSeoDto extends createZodDto(updateSeoSchema) {}
class ServiceDto extends createZodDto(serviceInputSchema) {}
class FaqDto extends createZodDto(faqInputSchema) {}
class CredentialDto extends createZodDto(credentialInputSchema) {}
class UpdateMediaDto extends createZodDto(updateMediaSchema) {}
class PublishDto extends createZodDto(publishSchema) {}

/** Multipart text fields arrive as JSON strings. */
export function parseJsonField<T>(raw: unknown, schema: { safeParse: (v: unknown) => { success: boolean; data?: T } }, path: string): T | undefined {
  if (raw === undefined || raw === "") return undefined;
  try {
    const parsed = schema.safeParse(typeof raw === "string" ? JSON.parse(raw) : raw);
    if (parsed.success) return parsed.data;
  } catch {
    /* fall through */
  }
  throw AppError.validation([{ path, message: "validation.invalid" }]);
}

@ApiTags("cms")
@RequirePermissions(PERMISSIONS.CMS_EDIT)
@Controller("cms")
export class CmsController {
  constructor(
    private readonly cms: CmsService,
    private readonly documents: CmsDocumentService,
    private readonly media: MediaService,
    private readonly publisher: PublishService,
  ) {}

  @Get("overview")
  @ApiOperation({ summary: "Unpublished changes, missing translations, counts." })
  overview() {
    return this.cms.overview();
  }

  @Get("document")
  @ApiOperation({ summary: "The whole draft website (pages, sections, SEO, services, FAQ, credentials, settings)." })
  document() {
    return this.cms.draft();
  }

  @Get("preview-site")
  @ApiOperation({ summary: "The draft website rendered for one language, exactly as the public site will show it." })
  async previewSite(@Query("locale") locale: string) {
    if (!isLocale(locale)) throw AppError.validation([{ path: "locale", message: "validation.invalid" }]);
    return this.documents.render(await this.documents.load("draft"), locale, new Date());
  }

  // Sections and SEO
  @Patch("sections/:id")
  async updateSection(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdateSectionDto, @CurrentUser() user: AuthUser) {
    await this.cms.updateSection(id, body, user);
    return { saved: true };
  }

  @Post("pages/:pageId/sections/reorder")
  @HttpCode(200)
  async reorderSections(@Param("pageId", ParseUUIDPipe) pageId: string, @Body() body: ReorderDto) {
    await this.cms.reorderSections(pageId, body.ids);
    return { saved: true };
  }

  @Patch("pages/:pageId/seo")
  async updateSeo(@Param("pageId", ParseUUIDPipe) pageId: string, @Body() body: UpdateSeoDto, @CurrentUser() user: AuthUser) {
    await this.cms.updateSeo(pageId, body, user);
    return { saved: true };
  }

  // Services
  @Post("services")
  createService(@Body() body: ServiceDto, @CurrentUser() user: AuthUser) {
    return this.cms.saveService(null, body, user);
  }
  @Patch("services/:id")
  updateService(@Param("id", ParseUUIDPipe) id: string, @Body() body: ServiceDto, @CurrentUser() user: AuthUser) {
    return this.cms.saveService(id, body, user);
  }
  @Delete("services/:id")
  async deleteService(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.cms.remove("ServicePublic", id, user);
    return { deleted: true };
  }
  @Post("services/reorder")
  @HttpCode(200)
  async reorderServices(@Body() body: ReorderDto) {
    await this.cms.reorder("servicePublic", body.ids);
    return { saved: true };
  }

  // FAQ
  @Post("faqs")
  createFaq(@Body() body: FaqDto, @CurrentUser() user: AuthUser) {
    return this.cms.saveFaq(null, body, user);
  }
  @Patch("faqs/:id")
  updateFaq(@Param("id", ParseUUIDPipe) id: string, @Body() body: FaqDto, @CurrentUser() user: AuthUser) {
    return this.cms.saveFaq(id, body, user);
  }
  @Delete("faqs/:id")
  async deleteFaq(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.cms.remove("Faq", id, user);
    return { deleted: true };
  }
  @Post("faqs/reorder")
  @HttpCode(200)
  async reorderFaqs(@Body() body: ReorderDto) {
    await this.cms.reorder("faq", body.ids);
    return { saved: true };
  }

  // Credentials and memberships
  @Post("credentials")
  createCredential(@Body() body: CredentialDto, @CurrentUser() user: AuthUser) {
    return this.cms.saveCredential(null, body, user);
  }
  @Patch("credentials/:id")
  updateCredential(@Param("id", ParseUUIDPipe) id: string, @Body() body: CredentialDto, @CurrentUser() user: AuthUser) {
    return this.cms.saveCredential(id, body, user);
  }
  @Delete("credentials/:id")
  async deleteCredential(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.cms.remove("Credential", id, user);
    return { deleted: true };
  }
  @Post("credentials/reorder")
  @HttpCode(200)
  async reorderCredentials(@Body() body: ReorderDto) {
    await this.cms.reorder("credential", body.ids);
    return { saved: true };
  }

  // Clinic information
  @Patch("settings/:key")
  @ApiOperation({ summary: `Clinic information: one of ${SITE_SETTING_KEYS.join(", ")}.` })
  updateSetting(@Param("key") key: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    if (!(SITE_SETTING_KEYS as string[]).includes(key)) throw AppError.notFound();
    return this.cms.updateSetting(key as SiteSettingKey, body, user);
  }

  // Media library
  @Get("media")
  listMedia() {
    return this.media.list();
  }

  @Post("media")
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        file: { type: "string", format: "binary" },
        altText: { type: "string", description: 'JSON {"fa":"…","ps":"…","en":"…"}' },
        crop: { type: "string", description: 'JSON {"x":0,"y":0,"width":800,"height":600} in original pixels' },
      },
      required: ["file"],
    },
  })
  @ApiOperation({ summary: "Upload a JPEG/PNG/WebP image (≤10 MB). Stored as WebP, resized, metadata removed." })
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  uploadMedia(
    @UploadedFile() file: { buffer: Buffer; size: number; mimetype: string } | undefined,
    @Body() body: { altText?: string; crop?: string },
    @CurrentUser() user: AuthUser,
  ) {
    const altText = parseJsonField(body.altText, localizedTextSchema, "altText");
    const crop = parseJsonField(body.crop, cropSchema, "crop");
    return this.media.upload(file, { altText, crop }, user);
  }

  @Get("media/:id/original")
  @ApiOperation({ summary: "Uncropped original of an image (for the crop editor)." })
  async mediaOriginal(@Param("id", ParseUUIDPipe) id: string, @Res() res: Response) {
    const file = await this.media.openOriginal(id);
    res.setHeader("Content-Type", "image/webp");
    res.setHeader("Cache-Control", "private, max-age=600");
    file.stream.pipe(res);
  }

  @Patch("media/:id")
  updateMedia(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdateMediaDto, @CurrentUser() user: AuthUser) {
    return this.media.update(id, body, user);
  }

  @Delete("media/:id")
  async deleteMedia(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.media.remove(id, await this.cms.mediaUsage(id), user);
    return { deleted: true };
  }

  // Publishing and history
  @Get("revisions")
  revisions() {
    return this.publisher.revisions();
  }

  @Post("publish")
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.CMS_EDIT, PERMISSIONS.CMS_PUBLISH)
  @ApiOperation({ summary: "Make the whole draft website live, store a revision and refresh the website." })
  publish(@Body() body: PublishDto, @CurrentUser() user: AuthUser) {
    return this.publisher.publish(user, body.note);
  }

  @Post("revisions/:id/restore")
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.CMS_EDIT, PERMISSIONS.CMS_PUBLISH)
  @ApiOperation({ summary: "Restore a published version (drafts + live website) in one step." })
  restore(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.publisher.restore(id, user);
  }
}
