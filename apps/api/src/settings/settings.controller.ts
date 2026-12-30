import { Body, Controller, Get, Put } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import { PERMISSIONS, clinicSettingsSchema } from "@arya-hms/shared";
import { CurrentUser, RequirePermissions } from "../common/decorators";
import type { AuthUser } from "../auth/auth.types";
import { SettingsService } from "./settings.service";

class ClinicSettingsDto extends createZodDto(clinicSettingsSchema) {}

@ApiTags("settings")
@RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
@Controller("settings")
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get("clinic")
  @ApiOperation({ summary: "Clinic profile: name, printed letterhead, temperature unit, default digits, number prefixes." })
  get(@CurrentUser() user: AuthUser) {
    return this.settings.get(user);
  }

  @Put("clinic")
  @ApiOperation({ summary: "Save the clinic profile. Changing a prefix does not renumber existing documents." })
  update(@Body() body: ClinicSettingsDto, @CurrentUser() user: AuthUser) {
    return this.settings.update(body, user);
  }
}
