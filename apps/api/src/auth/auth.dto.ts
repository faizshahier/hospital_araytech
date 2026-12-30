import { createZodDto } from "nestjs-zod";
import { changePasswordSchema, loginSchema, updatePreferencesSchema } from "@arya-hms/shared";

export class LoginDto extends createZodDto(loginSchema) {}
export class ChangePasswordDto extends createZodDto(changePasswordSchema) {}
export class UpdatePreferencesDto extends createZodDto(updatePreferencesSchema) {}
