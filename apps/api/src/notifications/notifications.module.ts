import { Global, Module } from "@nestjs/common";
import { NotificationsController } from "./notifications.controller";
import { InAppChannel, NotificationsService } from "./notifications.service";

@Global()
@Module({ controllers: [NotificationsController], providers: [InAppChannel, NotificationsService], exports: [NotificationsService] })
export class NotificationsModule {}
