import { Body, Controller, Get, HttpCode, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import { markNotificationsSchema } from "@arya-hms/shared";
import { CurrentUser } from "../common/decorators";
import { SkipAudit } from "../audit/audit.interceptor";
import type { AuthUser } from "../auth/auth.types";
import { NotificationsService } from "./notifications.service";

class MarkDto extends createZodDto(markNotificationsSchema) {}

@ApiTags("notifications")
@SkipAudit()
@Controller("notifications")
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: "Your latest in-app notifications and the unread count." })
  mine(@CurrentUser() user: AuthUser) {
    return this.notifications.mine(user);
  }

  @Post("read")
  @HttpCode(200)
  @ApiOperation({ summary: "Mark notifications as read (ids, or all: true)." })
  read(@Body() body: MarkDto, @CurrentUser() user: AuthUser) {
    return this.notifications.markRead(user, body);
  }
}
