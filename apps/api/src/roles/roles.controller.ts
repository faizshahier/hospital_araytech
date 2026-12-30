import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import { PERMISSIONS, createRoleSchema, updateRoleSchema } from "@arya-hms/shared";
import { CurrentUser, RequirePermissions } from "../common/decorators";
import type { AuthUser } from "../auth/auth.types";
import { RolesService } from "./roles.service";

class CreateRoleDto extends createZodDto(createRoleSchema) {}
class UpdateRoleDto extends createZodDto(updateRoleSchema) {}

@ApiTags("roles")
@RequirePermissions(PERMISSIONS.ROLES_MANAGE)
@Controller()
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get("permissions")
  @ApiOperation({ summary: "Catalog of permission keys." })
  catalog() {
    return this.roles.catalog();
  }

  @Get("roles")
  list() {
    return this.roles.list();
  }

  @Post("roles")
  create(@Body() body: CreateRoleDto, @CurrentUser() actor: AuthUser) {
    return this.roles.create(body, actor);
  }

  @Patch("roles/:id")
  update(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdateRoleDto, @CurrentUser() actor: AuthUser) {
    return this.roles.update(id, body, actor);
  }

  @Delete("roles/:id")
  async remove(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() actor: AuthUser) {
    await this.roles.remove(id, actor);
    return { deleted: true };
  }
}
