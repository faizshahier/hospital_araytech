import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import {
  PERMISSIONS,
  adminResetPasswordSchema,
  createUserSchema,
  paginationQuerySchema,
  updateUserSchema,
} from "@arya-hms/shared";
import { CurrentUser, RequirePermissions } from "../common/decorators";
import type { AuthUser } from "../auth/auth.types";
import { UsersService } from "./users.service";

class CreateUserDto extends createZodDto(createUserSchema) {}
class UpdateUserDto extends createZodDto(updateUserSchema) {}
class ResetPasswordDto extends createZodDto(adminResetPasswordSchema) {}
class ListQueryDto extends createZodDto(paginationQuerySchema) {}

@ApiTags("users")
@RequirePermissions(PERMISSIONS.USERS_MANAGE)
@Controller("users")
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: "List staff users of the clinic (search with q, paginate with page/pageSize)." })
  list(@Query() query: ListQueryDto) {
    return this.users.list(query);
  }

  @Get(":id")
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.users.get(id);
  }

  @Post()
  create(@Body() body: CreateUserDto, @CurrentUser() actor: AuthUser) {
    return this.users.create(body, actor);
  }

  @Patch(":id")
  update(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdateUserDto, @CurrentUser() actor: AuthUser) {
    return this.users.update(id, body, actor);
  }

  @Post(":id/reset-password")
  @HttpCode(200)
  @ApiOperation({ summary: "Set a new password for a user, unlock the account and end their sessions." })
  async resetPassword(@Param("id", ParseUUIDPipe) id: string, @Body() body: ResetPasswordDto, @CurrentUser() actor: AuthUser) {
    await this.users.resetPassword(id, body, actor);
    return { reset: true };
  }

  @Delete(":id")
  @ApiOperation({ summary: "Soft-delete a user and end their sessions." })
  async remove(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() actor: AuthUser) {
    await this.users.remove(id, actor);
    return { deleted: true };
  }
}
