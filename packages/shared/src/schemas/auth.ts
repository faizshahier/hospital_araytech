import { z } from "zod";
import { localeSchema, uuidSchema } from "./common";
import { DIGIT_STYLE, THEME } from "../enums";
import { ALL_PERMISSIONS } from "../permissions";

/** Password policy: 10–128 characters, at least one letter and one digit. */
export const passwordSchema = z
  .string()
  .min(10, "validation.password_too_short")
  .max(128, "validation.password_too_long")
  .regex(/[A-Za-z]/, "validation.password_needs_letter")
  .regex(/\d/, "validation.password_needs_digit");

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email("validation.email_invalid")).pipe(z.string().max(254));

export const loginSchema = z.object({
  email: emailSchema,
  // Login only checks presence; the policy applies when a password is set.
  password: z.string().min(1, "validation.required").max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "validation.required").max(128),
    newPassword: passwordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: "validation.password_same_as_current",
    path: ["newPassword"],
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const adminResetPasswordSchema = z.object({ newPassword: passwordSchema });
export type AdminResetPasswordInput = z.infer<typeof adminResetPasswordSchema>;

export const permissionKeySchema = z.enum(ALL_PERMISSIONS as [string, ...string[]]);

export const createUserSchema = z.object({
  email: emailSchema,
  fullName: z.string().trim().min(2, "validation.name_too_short").max(120),
  password: passwordSchema,
  locale: localeSchema.default("fa"),
  roleIds: z.array(uuidSchema).min(1, "validation.role_required"),
  /** Extra permissions granted to this user only (e.g. cms.edit). */
  extraPermissions: z.array(permissionKeySchema).default([]),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z
  .object({
    fullName: z.string().trim().min(2, "validation.name_too_short").max(120),
    locale: localeSchema,
    digitStyle: z.enum(DIGIT_STYLE),
    theme: z.enum(THEME),
    isActive: z.boolean(),
    roleIds: z.array(uuidSchema).min(1, "validation.role_required"),
    extraPermissions: z.array(permissionKeySchema),
  })
  .partial();
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

/** Fields a user may change on their own profile. */
export const updatePreferencesSchema = z
  .object({ locale: localeSchema, digitStyle: z.enum(DIGIT_STYLE), theme: z.enum(THEME) })
  .partial();
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;

export const createRoleSchema = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{1,48}$/, "validation.role_key_invalid"),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
  permissions: z.array(permissionKeySchema).default([]),
});
export type CreateRoleInput = z.infer<typeof createRoleSchema>;

export const updateRoleSchema = createRoleSchema.omit({ key: true }).partial();
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;

/** Shape returned by GET /auth/me. */
export interface CurrentUser {
  id: string;
  email: string;
  fullName: string;
  clinicId: string;
  locale: z.infer<typeof localeSchema>;
  digitStyle: (typeof DIGIT_STYLE)[number];
  theme: (typeof THEME)[number];
  roles: { id: string; key: string; name: string }[];
  permissions: string[];
}
