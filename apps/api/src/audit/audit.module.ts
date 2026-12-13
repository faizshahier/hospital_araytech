import { Global, Module } from "@nestjs/common";
import { ActivityService } from "./activity.service";
import { AuditService } from "./audit.service";
import { AuditLogController } from "./audit-log.controller";

@Global()
@Module({ controllers: [AuditLogController], providers: [ActivityService, AuditService], exports: [ActivityService, AuditService] })
export class AuditModule {}
