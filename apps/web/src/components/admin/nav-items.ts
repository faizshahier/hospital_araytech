import type { IconType } from "react-icons";
import {
  FaCalendarDays,
  FaChartLine,
  FaFileMedical,
  FaGauge,
  FaGear,
  FaGlobe,
  FaHospitalUser,
  FaReceipt,
  FaStethoscope,
  FaUserDoctor,
  FaUsers,
} from "react-icons/fa6";
import { PERMISSIONS, type PermissionKey } from "@arya-hms/shared";

export interface AdminNavItem {
  key: "dashboard" | "patients" | "appointments" | "doctors" | "services" | "medical" | "billing" | "reports" | "website" | "users" | "settings";
  href: string;
  icon: IconType;
  /** "main": pill tabs across the top. "tools": the dock (start side on desktop, More sheet on phones). */
  group: "main" | "tools";
  /** Shown when the user has ANY of these permissions (empty = everyone). */
  anyOf: PermissionKey[];
  /** Built in a later phase: listed but not clickable yet. */
  soon?: boolean;
}

export const ADMIN_NAV: AdminNavItem[] = [
  { key: "dashboard", href: "/admin", icon: FaGauge, group: "main", anyOf: [] },
  { key: "patients", href: "/admin/patients", icon: FaHospitalUser, group: "main", anyOf: [PERMISSIONS.PATIENTS_READ, PERMISSIONS.PATIENTS_READ_OWN] },
  {
    key: "appointments",
    href: "/admin/appointments",
    icon: FaCalendarDays,
    group: "main",
    anyOf: [PERMISSIONS.APPOINTMENTS_READ, PERMISSIONS.APPOINTMENTS_READ_OWN, PERMISSIONS.APPOINTMENTS_CREATE],
  },
  {
    key: "doctors",
    href: "/admin/doctors",
    icon: FaUserDoctor,
    group: "main",
    anyOf: [PERMISSIONS.APPOINTMENTS_READ, PERMISSIONS.APPOINTMENTS_READ_OWN, PERMISSIONS.APPOINTMENTS_CREATE, PERMISSIONS.DOCTORS_MANAGE],
  },
  { key: "medical", href: "/admin/medical", icon: FaFileMedical, group: "main", anyOf: [PERMISSIONS.MEDICAL_READ] },
  { key: "billing", href: "/admin/billing", icon: FaReceipt, group: "main", anyOf: [PERMISSIONS.PAYMENTS_READ] },
  {
    key: "reports",
    href: "/admin/reports",
    icon: FaChartLine,
    group: "main",
    anyOf: [PERMISSIONS.REPORTS_FINANCIAL, PERMISSIONS.REPORTS_OPERATIONAL],
  },
  { key: "services", href: "/admin/services", icon: FaStethoscope, group: "tools", anyOf: [PERMISSIONS.SERVICES_MANAGE, PERMISSIONS.PAYMENTS_READ] },
  { key: "website", href: "/admin/website", icon: FaGlobe, group: "tools", anyOf: [PERMISSIONS.CMS_EDIT] },
  { key: "users", href: "/admin/users", icon: FaUsers, group: "tools", anyOf: [PERMISSIONS.USERS_MANAGE, PERMISSIONS.ROLES_MANAGE] },
  { key: "settings", href: "/admin/settings", icon: FaGear, group: "tools", anyOf: [PERMISSIONS.SETTINGS_MANAGE, PERMISSIONS.AUDIT_READ] },
];

export function visibleNav(permissions: readonly string[]): AdminNavItem[] {
  const granted = new Set(permissions);
  return ADMIN_NAV.filter((item) => item.anyOf.length === 0 || item.anyOf.some((p) => granted.has(p)));
}
