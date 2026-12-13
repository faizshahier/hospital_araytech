/**
 * Permission keys. Authorization is always checked against these keys, never against role names,
 * so new roles can be created at runtime as bundles of permissions.
 */
export const PERMISSIONS = {
  // Website CMS
  CMS_EDIT: "cms.edit",
  CMS_PUBLISH: "cms.publish",
  // Users, roles and clinic settings
  USERS_MANAGE: "users.manage",
  ROLES_MANAGE: "roles.manage",
  SETTINGS_MANAGE: "settings.manage",
  // Doctors (profiles, photos, specialties, services) and the clinic service catalog
  DOCTORS_MANAGE: "doctors.manage",
  SERVICES_MANAGE: "services.manage",
  // Patient demographics
  PATIENTS_READ: "patients.read",
  /** Only the patients who booked with the doctor linked to this user; medical access follows the same rule. */
  PATIENTS_READ_OWN: "patients.read_own",
  PATIENTS_CREATE: "patients.create",
  PATIENTS_UPDATE: "patients.update",
  PATIENTS_DELETE: "patients.delete",
  // Medical records, diagnoses, prescriptions
  MEDICAL_READ: "medical.read",
  MEDICAL_CREATE: "medical.create",
  MEDICAL_UPDATE: "medical.update",
  MEDICAL_DELETE: "medical.delete",
  // Appointments — "_own" variants limit a doctor to their own appointments
  APPOINTMENTS_READ: "appointments.read",
  APPOINTMENTS_CREATE: "appointments.create",
  APPOINTMENTS_UPDATE: "appointments.update",
  APPOINTMENTS_DELETE: "appointments.delete",
  APPOINTMENTS_READ_OWN: "appointments.read_own",
  APPOINTMENTS_UPDATE_OWN: "appointments.update_own",
  // Payments and receipts
  PAYMENTS_READ: "payments.read",
  PAYMENTS_CREATE: "payments.create",
  PAYMENTS_REFUND: "payments.refund",
  PAYMENTS_REVERSE: "payments.reverse",
  // Expenses and financial reports
  EXPENSES_READ: "expenses.read",
  EXPENSES_MANAGE: "expenses.manage",
  REPORTS_FINANCIAL: "reports.financial",
  REPORTS_OPERATIONAL: "reports.operational",
  // Audit
  AUDIT_READ: "audit.read",
  // Reserved for future modules (not built yet; granted only to Super Admin)
  LAB_ACCESS: "lab.access",
  PHARMACY_ACCESS: "pharmacy.access",
  INVENTORY_ACCESS: "inventory.access",
  INSURANCE_ACCESS: "insurance.access",
  PORTAL_ACCESS: "portal.access",
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
export const ALL_PERMISSIONS: readonly PermissionKey[] = Object.values(PERMISSIONS);

export function isPermissionKey(value: unknown): value is PermissionKey {
  return typeof value === "string" && (ALL_PERMISSIONS as readonly string[]).includes(value);
}

/** Grouping used for the role editor UI and for seeding the permissions table ("patients.read" -> "patients"). */
export function permissionGroup(key: PermissionKey): string {
  return key.split(".")[0] ?? key;
}

export const SYSTEM_ROLES = {
  SUPER_ADMIN: "super_admin",
  DOCTOR: "doctor",
  RECEPTIONIST: "receptionist",
  ACCOUNTANT: "accountant",
} as const;
export type SystemRoleKey = (typeof SYSTEM_ROLES)[keyof typeof SYSTEM_ROLES];

const P = PERMISSIONS;

/** Default permission matrix (master prompt, Part A3). Editable at runtime; this is only the seed. */
export const DEFAULT_ROLE_PERMISSIONS: Record<SystemRoleKey, readonly PermissionKey[]> = {
  super_admin: ALL_PERMISSIONS,
  doctor: [
    P.PATIENTS_READ_OWN,
    P.PATIENTS_UPDATE,
    P.MEDICAL_READ,
    P.MEDICAL_CREATE,
    P.MEDICAL_UPDATE,
    P.MEDICAL_DELETE,
    P.APPOINTMENTS_READ_OWN,
    P.APPOINTMENTS_UPDATE_OWN,
    P.PAYMENTS_READ,
  ],
  receptionist: [
    P.PATIENTS_READ,
    P.PATIENTS_CREATE,
    P.PATIENTS_UPDATE,
    P.APPOINTMENTS_READ,
    P.APPOINTMENTS_CREATE,
    P.APPOINTMENTS_UPDATE,
    P.APPOINTMENTS_DELETE,
    P.PAYMENTS_READ,
    P.PAYMENTS_CREATE,
  ],
  accountant: [
    P.PATIENTS_READ,
    P.APPOINTMENTS_READ,
    P.PAYMENTS_READ,
    P.PAYMENTS_CREATE,
    P.PAYMENTS_REFUND,
    P.PAYMENTS_REVERSE,
    P.EXPENSES_READ,
    P.EXPENSES_MANAGE,
    P.REPORTS_FINANCIAL,
  ],
};

/** True when the granted set contains every required key. */
export function hasAllPermissions(granted: Iterable<string>, required: readonly string[]): boolean {
  const set = granted instanceof Set ? (granted as Set<string>) : new Set(granted);
  return required.every((key) => set.has(key));
}

/** Appointment statuses that make someone "my patient" for a doctor with patients.read_own. */
export const OWN_PATIENT_APPOINTMENT_STATUSES = ["confirmed", "checked_in", "completed"] as const;

/** True when the granted set contains at least one of the keys (used for "read" OR "read_own"). */
export function hasAnyPermission(granted: Iterable<string>, anyOf: readonly string[]): boolean {
  const set = granted instanceof Set ? (granted as Set<string>) : new Set(granted);
  return anyOf.some((key) => set.has(key));
}
