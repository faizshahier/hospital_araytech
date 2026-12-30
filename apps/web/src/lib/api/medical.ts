"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  MedicalHistoryView,
  MedicalNoteView,
  MedicalRecordInput,
  MedicalRecordView,
  MedicalRevisionView,
  MedicineInput,
  MedicineView,
  PrescriptionInput,
  PrescriptionPrintView,
  PrescriptionView,
  VisitDetailView,
  VisitSummaryView,
  VitalsInput,
  VitalsView,
} from "@arya-hms/shared";
import { call } from "./clinic";

export const medicalKeys = {
  visits: (q: Record<string, unknown>) => ["visits", "list", q] as const,
  visit: (id: string) => ["visits", id] as const,
  history: (patientId: string) => ["patients", patientId, "medical"] as const,
  medicines: (q: Record<string, unknown>) => ["medicines", q] as const,
  print: (id: string) => ["prescriptions", id, "print"] as const,
};

/** Everything that shows medical data: refreshed after any medical change. */
function useInvalidateMedical() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ["visits"] });
    void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "patients" && q.queryKey[2] === "medical" });
    void qc.invalidateQueries({ queryKey: ["prescriptions"] });
  };
}

// ───────────── Visits ─────────────

export function useVisits(query: { date?: string; status?: string; doctorId?: string }) {
  return useQuery({
    queryKey: medicalKeys.visits(query),
    queryFn: () => call<VisitSummaryView[]>("GET", "/api/v1/visits", { query: { ...query, doctorId: query.doctorId || undefined, status: query.status || undefined } }),
  });
}

export function useVisit(id: string) {
  return useQuery({ queryKey: medicalKeys.visit(id), queryFn: () => call<VisitDetailView>("GET", `/api/v1/visits/${id}`) });
}

export function useSaveVitals(visitId: string) {
  const invalidate = useInvalidateMedical();
  return useMutation({
    mutationFn: (body: VitalsInput) => call<VitalsView>("PUT", `/api/v1/visits/${visitId}/vitals`, { body }),
    onSuccess: invalidate,
  });
}

export function useUpdateVisit(visitId: string) {
  const invalidate = useInvalidateMedical();
  return useMutation({
    mutationFn: (body: { referringDoctorName: string | null }) => call("PATCH", `/api/v1/visits/${visitId}`, { body }),
    onSuccess: invalidate,
  });
}

// ───────────── History, records, notes ─────────────

export function useMedicalHistory(patientId: string, enabled = true) {
  return useQuery({
    queryKey: medicalKeys.history(patientId),
    queryFn: () => call<MedicalHistoryView>("GET", `/api/v1/patients/${patientId}/medical`),
    enabled,
  });
}

export function useSaveRecord() {
  const invalidate = useInvalidateMedical();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: MedicalRecordInput }) =>
      id
        ? call<MedicalRecordView>("PATCH", `/api/v1/medical-records/${id}`, { body: { summary: body.summary, diagnoses: body.diagnoses, treatments: body.treatments } })
        : call<MedicalRecordView>("POST", "/api/v1/medical-records", { body }),
    onSuccess: invalidate,
  });
}

export function useDeleteRecord() {
  const invalidate = useInvalidateMedical();
  return useMutation({ mutationFn: (id: string) => call("DELETE", `/api/v1/medical-records/${id}`), onSuccess: invalidate });
}

export function useAddNote(patientId: string) {
  const invalidate = useInvalidateMedical();
  return useMutation({
    mutationFn: (body: string) => call<MedicalNoteView>("POST", `/api/v1/patients/${patientId}/medical-notes`, { body: { body } }),
    onSuccess: invalidate,
  });
}

/** Earlier versions, fetched only when opened (each view is audited). Never cached: an edit may just have added one. */
export function useMedicalRevisions(patientId: string, entityId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["patients", patientId, "medical", "revisions", entityId ?? "all"],
    queryFn: () => call<MedicalRevisionView[]>("GET", `/api/v1/patients/${patientId}/medical-revisions`, { query: { entityId } }),
    enabled,
    staleTime: 0,
  });
}

// ───────────── Prescriptions ─────────────

export function useSavePrescription() {
  const invalidate = useInvalidateMedical();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: PrescriptionInput }) => {
      if (!id) return call<PrescriptionView>("POST", "/api/v1/prescriptions", { body });
      const { visitId: _ignored, ...rest } = body;
      void _ignored;
      return call<PrescriptionView>("PATCH", `/api/v1/prescriptions/${id}`, { body: rest });
    },
    onSuccess: invalidate,
  });
}

export function usePrescriptionPrint(id: string) {
  return useQuery({ queryKey: medicalKeys.print(id), queryFn: () => call<PrescriptionPrintView>("GET", `/api/v1/prescriptions/${id}/print`), retry: false });
}

export const markPrinted = (id: string) => call<{ printCount: number }>("POST", `/api/v1/prescriptions/${id}/print`);

// ───────────── Medicines catalog ─────────────

export function useMedicines(query: { q?: string; includeInactive?: boolean; limit?: number }, enabled = true) {
  return useQuery({
    queryKey: medicalKeys.medicines(query),
    queryFn: () => call<MedicineView[]>("GET", "/api/v1/medicines", { query: { ...query, q: query.q || undefined } }),
    enabled,
    staleTime: 30_000,
  });
}

export function useSaveMedicine() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: Partial<MedicineInput> & { isActive?: boolean } }) =>
      id ? call<MedicineView>("PATCH", `/api/v1/medicines/${id}`, { body }) : call<MedicineView>("POST", "/api/v1/medicines", { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["medicines"] }),
  });
}
