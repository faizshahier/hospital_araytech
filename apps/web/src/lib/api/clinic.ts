"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AppointmentView,
  ChangeStatusInput,
  ConfirmRequestInput,
  CreateAppointmentInput,
  CreatePatientInput,
  DoctorView,
  PageMeta,
  PatientAllergyInput,
  PatientContactInput,
  PatientDocumentView,
  PatientProfile,
  PatientSummary,
  RescheduleAppointmentInput,
  SlotView,
  TimeOffInput,
  UpdatePatientInput,
  WeeklyScheduleInput,
} from "@arya-hms/shared";
import { ApiError, api, refreshSession } from "./client";

/* The generated client has no response types for these endpoints yet. */
/* eslint-disable @typescript-eslint/no-explicit-any */
const anyApi = api as any;
/* eslint-enable @typescript-eslint/no-explicit-any */

type Envelope<T> = { success: true; data: T; meta?: PageMeta } | { success: false; error: { code: string; message: string; details?: unknown } };

export async function send<T>(method: string, path: string, opts?: { body?: unknown; query?: Record<string, unknown> }): Promise<{ data: T; meta?: PageMeta }> {
  let result: { data?: unknown; error?: unknown; response: Response };
  try {
    result = await anyApi[method](path, { body: opts?.body, params: { query: opts?.query } });
  } catch {
    throw new ApiError(0, "NETWORK", "errors.network");
  }
  const body = (result.data ?? result.error) as Envelope<T> | undefined;
  if (result.response.ok && body?.success) return { data: body.data, meta: body.meta };
  if (body && !body.success) throw new ApiError(result.response.status, body.error.code, body.error.message, body.error.details);
  throw new ApiError(result.response.status, "INTERNAL", "errors.internal");
}
export const call = async <T>(method: string, path: string, opts?: { body?: unknown; query?: Record<string, unknown> }) => (await send<T>(method, path, opts)).data;

export const keys = {
  patients: (q: Record<string, unknown>) => ["patients", "list", q] as const,
  patient: (id: string) => ["patients", id] as const,
  patientPart: (id: string, part: string) => ["patients", id, part] as const,
  doctors: ["doctors"] as const,
  timeOff: (id: string) => ["doctors", id, "time-off"] as const,
  slots: (doctorId: string, date: string) => ["doctors", doctorId, "slots", date] as const,
  appointments: (q: Record<string, unknown>) => ["appointments", q] as const,
  requests: (status: string) => ["appointment-requests", status] as const,
};

// ───────────── Patients ─────────────

export function usePatients(query: { q?: string; page: number; pageSize: number; sex?: string; sort?: string }) {
  return useQuery({
    queryKey: keys.patients(query),
    queryFn: () => send<PatientSummary[]>("GET", "/api/v1/patients", { query: Object.fromEntries(Object.entries(query).filter(([, v]) => v !== "" && v !== undefined)) }),
    placeholderData: keepPreviousData,
  });
}

export function usePatient(id: string) {
  return useQuery({ queryKey: keys.patient(id), queryFn: () => call<PatientProfile>("GET", `/api/v1/patients/${id}`) });
}

export interface VisitRow {
  id: string;
  visitNo: string;
  registeredAt: string;
  status: string;
  consultant: string;
  referringDoctorName: string | null;
  appointmentId: string | null;
}

export function usePatientVisits(id: string) {
  return useQuery({ queryKey: keys.patientPart(id, "visits"), queryFn: () => call<VisitRow[]>("GET", `/api/v1/patients/${id}/visits`) });
}

export function usePatientDocuments(id: string) {
  return useQuery({ queryKey: keys.patientPart(id, "documents"), queryFn: () => call<PatientDocumentView[]>("GET", `/api/v1/patients/${id}/documents`) });
}

function usePatientMutation<V, R = unknown>(id: string | null, fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["patients"] });
      if (id) await qc.invalidateQueries({ queryKey: keys.patient(id) });
    },
  });
}

export const useCreatePatient = () => usePatientMutation(null, (body: CreatePatientInput) => call<PatientSummary>("POST", "/api/v1/patients", { body }));
export const useUpdatePatient = (id: string) => usePatientMutation(id, (body: UpdatePatientInput) => call<PatientProfile>("PATCH", `/api/v1/patients/${id}`, { body }));
export const useDeletePatient = (id: string) => usePatientMutation(id, () => call("DELETE", `/api/v1/patients/${id}`));
export const useAddContact = (id: string) => usePatientMutation(id, (body: PatientContactInput) => call("POST", `/api/v1/patients/${id}/contacts`, { body }));
export const useRemoveContact = (id: string) => usePatientMutation(id, (contactId: string) => call("DELETE", `/api/v1/patients/${id}/contacts/${contactId}`));
export const useAddAllergy = (id: string) => usePatientMutation(id, (body: PatientAllergyInput) => call("POST", `/api/v1/patients/${id}/allergies`, { body }));
export const useRemoveAllergy = (id: string) => usePatientMutation(id, (allergyId: string) => call("DELETE", `/api/v1/patients/${id}/allergies/${allergyId}`));
export const useRemoveDocument = (id: string) => usePatientMutation(id, (documentId: string) => call("DELETE", `/api/v1/patients/${id}/documents/${documentId}`));

export async function documentUrl(patientId: string, documentId: string) {
  return call<{ url: string }>("GET", `/api/v1/patients/${patientId}/documents/${documentId}/url`);
}

export function useUploadDocument(patientId: string) {
  return usePatientMutation(patientId, async ({ file, kind, title }: { file: File; kind: string; title: string }) => {
    const post = () => {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", kind);
      if (title) form.append("title", title);
      return fetch(`/api/v1/patients/${patientId}/documents`, { method: "POST", body: form, credentials: "include" });
    };
    let res = await post();
    if (res.status === 401 && (await refreshSession())) res = await post();
    const body = (await res.json().catch(() => null)) as Envelope<PatientDocumentView> | null;
    if (res.ok && body?.success) return body.data;
    if (body && !body.success) throw new ApiError(res.status, body.error.code, body.error.message, body.error.details);
    throw new ApiError(res.status, "INTERNAL", "errors.internal");
  });
}

// ───────────── Doctors and schedules ─────────────

export function useDoctors() {
  return useQuery({ queryKey: keys.doctors, queryFn: () => call<DoctorView[]>("GET", "/api/v1/doctors"), staleTime: 5 * 60_000 });
}

export function useSlots(doctorId: string | null, date: string | null, serviceId?: string | null) {
  return useQuery({
    queryKey: [...keys.slots(doctorId ?? "", date ?? ""), serviceId ?? ""],
    enabled: !!doctorId && !!date,
    queryFn: () => call<SlotView[]>("GET", "/api/v1/doctors/slots", { query: { doctorId, date, ...(serviceId ? { serviceId } : {}) } }),
  });
}

export interface TimeOffRow {
  id: string;
  startsAt: string;
  endsAt: string;
  reason: string | null;
}

export function useTimeOff(doctorId: string | null) {
  return useQuery({ queryKey: keys.timeOff(doctorId ?? ""), enabled: !!doctorId, queryFn: () => call<TimeOffRow[]>("GET", `/api/v1/doctors/${doctorId}/time-off`) });
}

function useScheduleMutation<V, R = unknown>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["doctors"] });
      await qc.invalidateQueries({ queryKey: ["appointments"] });
    },
  });
}

export const useSaveSchedule = () =>
  useScheduleMutation(({ doctorId, body }: { doctorId: string; body: WeeklyScheduleInput }) => call<DoctorView>("PUT", `/api/v1/doctors/${doctorId}/schedule`, { body }));
export const useAddTimeOff = () =>
  useScheduleMutation(({ doctorId, body }: { doctorId: string; body: TimeOffInput }) =>
    call<{ id: string; affectedAppointments: number }>("POST", `/api/v1/doctors/${doctorId}/time-off`, { body }),
  );
export const useRemoveTimeOff = () =>
  useScheduleMutation(({ doctorId, id }: { doctorId: string; id: string }) => call("DELETE", `/api/v1/doctors/${doctorId}/time-off/${id}`));

// ───────────── Appointments ─────────────

export function useAppointments(query: { from: string; to: string; doctorId?: string; patientId?: string }, enabled = true) {
  return useQuery({
    queryKey: keys.appointments(query),
    enabled,
    queryFn: () => call<AppointmentView[]>("GET", "/api/v1/appointments", { query: Object.fromEntries(Object.entries(query).filter(([, v]) => !!v)) }),
    placeholderData: keepPreviousData,
  });
}

function useAppointmentMutation<V, R = unknown>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["appointments"] }),
        qc.invalidateQueries({ queryKey: ["doctors"] }),
        qc.invalidateQueries({ queryKey: ["appointment-requests"] }),
        qc.invalidateQueries({ queryKey: ["patients"] }),
      ]);
    },
  });
}

export const useCreateAppointment = () => useAppointmentMutation((body: CreateAppointmentInput) => call<AppointmentView>("POST", "/api/v1/appointments", { body }));
export const useReschedule = () =>
  useAppointmentMutation(({ id, body }: { id: string; body: RescheduleAppointmentInput }) => call<AppointmentView>("PATCH", `/api/v1/appointments/${id}/reschedule`, { body }));
export const useChangeStatus = () =>
  useAppointmentMutation(({ id, body }: { id: string; body: ChangeStatusInput }) => call<AppointmentView>("POST", `/api/v1/appointments/${id}/status`, { body }));

// ───────────── Website requests ─────────────

export interface RequestRow {
  id: string;
  requestNo: string;
  fullName: string;
  phone: string;
  preferredDate: string | null;
  preferredTime: string | null;
  reason: string | null;
  notes: string | null;
  locale: string;
  status: "pending" | "confirmed" | "rejected";
  rejectionReason: string | null;
  createdAt: string;
  appointment: { id: string; startsAt: string } | null;
  doctor: { id: string; nameLatin: string; nameLocal: Record<string, string> } | null;
  service: { id: string; name: string; nameLocal: Record<string, string | null>; durationMinutes: number | null } | null;
}

export function useRequests(status: string) {
  return useQuery({
    queryKey: keys.requests(status),
    queryFn: () => call<RequestRow[]>("GET", "/api/v1/appointment-requests", { query: { status: status || undefined, pageSize: 50 } }),
  });
}

export const useConfirmRequest = () =>
  useAppointmentMutation(({ id, body }: { id: string; body: ConfirmRequestInput }) => call<AppointmentView>("POST", `/api/v1/appointment-requests/${id}/confirm`, { body }));
export const useRejectRequest = () =>
  useAppointmentMutation(({ id, reason }: { id: string; reason: string }) => call("POST", `/api/v1/appointment-requests/${id}/reject`, { body: { reason } }));
