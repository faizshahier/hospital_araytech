import { Module } from "@nestjs/common";
import { PublicModule } from "../public/public.module";
import { CmsController } from "./cms.controller";
import { CmsService } from "./cms.service";
import { MediaService } from "./media.service";
import { PublishService } from "./publish.service";

@Module({
  imports: [PublicModule],
  controllers: [CmsController],
  providers: [CmsService, MediaService, PublishService],
  exports: [MediaService],
})
export class CmsModule {}
