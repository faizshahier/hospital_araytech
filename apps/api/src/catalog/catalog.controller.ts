import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import { PERMISSIONS, serviceListQuerySchema, serviceSchema } from "@arya-hms/shared";
import { CurrentUser, RequireAnyPermission, RequirePermissions } from "../common/decorators";
import type { AuthUser } from "../auth/auth.types";
import { CatalogService } from "./catalog.service";

class ClinicServiceDto extends createZodDto(serviceSchema) {}
class ServiceListDto extends createZodDto(serviceListQuerySchema) {}

/** Everyone who books, bills or manages services can read the catalog. */
const READERS = [
  PERMISSIONS.SERVICES_MANAGE,
  PERMISSIONS.DOCTORS_MANAGE,
  PERMISSIONS.PAYMENTS_READ,
  PERMISSIONS.APPOINTMENTS_READ,
  PERMISSIONS.APPOINTMENTS_CREATE,
] as const;

@ApiTags("services")
@Controller("services")
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  @RequireAnyPermission(...READERS)
  @ApiOperation({ summary: "Clinic services, paged; filter by text, category, doctor and status." })
  list(@Query() query: ServiceListDto) {
    return this.catalog.list(query);
  }

  @Get("categories")
  @RequireAnyPermission(...READERS)
  categories() {
    return this.catalog.categories();
  }

  @Get(":id")
  @RequireAnyPermission(...READERS)
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.catalog.get(id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.SERVICES_MANAGE)
  @ApiOperation({ summary: "Add a service with its price, length and doctors." })
  create(@Body() body: ClinicServiceDto, @CurrentUser() user: AuthUser) {
    return this.catalog.create(body, user);
  }

  @Put(":id")
  @RequirePermissions(PERMISSIONS.SERVICES_MANAGE)
  @ApiOperation({ summary: "Replace a service. A new price applies to new invoices only." })
  update(@Param("id", ParseUUIDPipe) id: string, @Body() body: ClinicServiceDto, @CurrentUser() user: AuthUser) {
    return this.catalog.update(id, body, user);
  }

  @Delete(":id")
  @RequirePermissions(PERMISSIONS.SERVICES_MANAGE)
  @ApiOperation({ summary: "Delete an unused service, or archive one that invoices or appointments refer to." })
  remove(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.catalog.remove(id, user);
  }
}
