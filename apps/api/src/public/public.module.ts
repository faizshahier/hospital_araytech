import { Module } from "@nestjs/common";
import { CmsDocumentService } from "../cms/cms-document.service";
import { MediaService } from "../cms/media.service";
import { BookingService } from "./booking.service";
import { PublicController } from "./public.controller";
import { PublicSiteService } from "./public-site.service";

@Module({
  controllers: [PublicController],
  providers: [PublicSiteService, BookingService, CmsDocumentService, MediaService],
  exports: [PublicSiteService, CmsDocumentService],
})
export class PublicModule {}
