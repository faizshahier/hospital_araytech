import { z } from "zod";
import { APPOINTMENT_STATUS, type AppointmentStatus } from "../enums";
import { uuidSchema } from "./common";
import { createPatientSchema } from "./patients";
import { isoDateSchema } from "./public";

const isoDateTime = z.iso.datetime({ offset: true, message: "validation.datetime_invalid" });
const duration = z.coerce.number().int().min(5).max(240);

export const APPOINTMENT_SOURCES = ["reception", "phone", "walk_in", "website"] as const;

export const createAppointmentSchema = z.object({
  patientId: uuidSchema,
  doctorId: uuidSchema,
  startsAt: isoDateTime,
  /** Defaults to the service's length, else the doctor's slot length. */
  durationMinutes: duration.optional(),
  /** The service booked (added to the appointment; sets its length). */
  serviceId: uuidSchema.optional(),
  source: z.enum(APPOINTMENT_SOURCES).default("reception"),
  reason: z.string().trim().max(300).optional(),
  notes: z.string().trim().max(1000).optional(),
});
export type CreateAppointmentInput = z.input<typeof createAppointmentSchema>;

export const rescheduleAppointmentSchema = z.object({
  startsAt: isoDateTime,
  durationMinutes: duration.optional(),
  doctorId: uuidSchema.optional(),
});
export type RescheduleAppointmentInput = z.input<typeof rescheduleAppointmentSchema>;

export const STATUS_ACTIONS = ["confirmed", "checked_in", "completed", "cancelled", "no_show"] as const;
export const changeStatusSchema = z
  .object({ status: z.enum(STATUS_ACTIONS), reason: z.string().trim().max(300).optional() })
  .refine((v) => v.status !== "cancelled" || !!v.reason, { message: "validation.reason_required", path: ["reason"] });
export type ChangeStatusInput = z.input<typeof changeStatusSchema>;

/** Which status changes are allowed (everything else is refused). */
export const STATUS_TRANSITIONS: Record<AppointmentStatus, readonly AppointmentStatus[]> = {
  scheduled: ["confirmed", "checked_in", "cancelled", "no_show"],
  confirmed: ["checked_in", "cancelled", "no_show"],
  checked_in: ["completed"],
  completed: [],
  cancelled: [],
  no_show: [],
};

export function canTransition(from: AppointmentStatus, to: AppointmentStatus): boolean {
  return STATUS_TRANSITIONS[from].includes(to);
}

/** Appointments that still occupy their time slot. */
export const ACTIVE_APPOINTMENT_STATUSES: readonly AppointmentStatus[] = APPOINTMENT_STATUS.filter(
  (s) => s !== "cancelled" && s !== "no_show",
);

export const appointmentListQuerySchema = z.object({
  from: isoDateTime,
  to: isoDateTime,
  doctorId: uuidSchema.optional(),
  patientId: uuidSchema.optional(),
  status: z.enum(APPOINTMENT_STATUS).optional(),
});
export type AppointmentListQuery = z.infer<typeof appointmentListQuerySchema>;

/** With serviceId, a slot is free only when the whole service fits. */
export const slotsQuerySchema = z.object({ doctorId: uuidSchema, date: isoDateSchema, serviceId: uuidSchema.optional() });

export const weeklyScheduleSchema = z.object({
  blocks: z
    .array(
      z
        .object({
          weekday: z.number().int().min(0).max(6),
          startMinute: z.number().int().min(0).max(1439),
          endMinute: z.number().int().min(1).max(1440),
          slotMinutes: z.number().int().min(5).max(240).default(20),
          isActive: z.boolean().default(true),
        })
        .refine((b) => b.endMinute > b.startMinute, { message: "validation.time_range_invalid", path: ["endMinute"] }),
    )
    .max(21),
});
export type WeeklyScheduleInput = z.input<typeof weeklyScheduleSchema>;

export const timeOffSchema = z
  .object({ startsAt: isoDateTime, endsAt: isoDateTime, reason: z.string().trim().max(200).optional() })
  .refine((v) => v.endsAt > v.startsAt, { message: "validation.time_range_invalid", path: ["endsAt"] });
export type TimeOffInput = z.input<typeof timeOffSchema>;

/** Reception turns a website request into an appointment, for an existing or a newly registered patient. */
export const confirmRequestSchema = z
  .object({
    patientId: uuidSchema.optional(),
    newPatient: createPatientSchema.optional(),
    doctorId: uuidSchema,
    serviceId: uuidSchema.optional(),
    startsAt: isoDateTime,
    durationMinutes: duration.optional(),
  })
  .refine((v) => !!v.patientId !== !!v.newPatient, { message: "validation.patient_required", path: ["patientId"] });
export type ConfirmRequestInput = z.input<typeof confirmRequestSchema>;

export const rejectRequestSchema = z.object({ reason: z.string().trim().min(2, "validation.reason_required").max(300) });
export type RejectRequestInput = z.input<typeof rejectRequestSchema>;

// ───────────── Shapes returned by the API ─────────────

export interface AppointmentView {
  id: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  source: string;
  reason: string | null;
  notes: string | null;
  cancelledReason: string | null;
  doctor: { id: string; nameLatin: string; nameLocal: Record<string, string> };
  service: { id: string; name: string; nameLocal: Record<string, string | null> } | null;
  patient: { id: string; patientCode: string; nameLatin: string | null; nameLocal: string | null; phone: string | null };
  visitNo: string | null;
  visitId: string | null;
  requestNo: string | null;
}

export interface DoctorView {
  id: string;
  nameLatin: string;
  nameLocal: Record<string, string>;
  professionalTitle: Record<string, string>;
  /** Departments (specialties) of the doctor. */
  specialtyIds: string[];
  isActive: boolean;
  schedule: { id: string; weekday: number; startMinute: number; endMinute: number; slotMinutes: number; isActive: boolean }[];
}

export interface SlotView {
  startsAt: string;
  endsAt: string;
  available: boolean;
}
