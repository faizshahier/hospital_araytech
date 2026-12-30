"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CmsMedia,
  DoctorDetail,
  DoctorInput,
  DoctorListQuery,
  DoctorSummary,
  PricedServiceInput,
  ServiceListQuery,
  ServiceView,
  SpecialtyInput,
  SpecialtyView,
} from "@arya-hms/shared";
import { ApiError, refreshSession } from "./client";
import { call, send } from "./clinic";

const clean = (q: Record<string, unknown>) => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== "" && v !== undefined && v !== null));

/** Everything that shows doctors or services (calendars, pickers, billing) is refreshed after a change. */
function useInvalidateAll() {
  const qc = useQueryClient();
  return async () => {
    await Promise.all(["doctors", "doctor", "services", "specialties", "billing", "appointments"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
  };
}

// ───────────── Doctors ─────────────

export function useDoctorList(query: Partial<DoctorListQuery>) {
  return useQuery({
    queryKey: ["doctors", "search", query],
    queryFn: () => send<DoctorSummary[]>("GET", "/api/v1/doctors/search", { query: clean(query) }),
    placeholderData: keepPreviousData,
  });
}

export function useDoctor(id: string | null) {
  return useQuery({ queryKey: ["doctor", id], enabled: !!id, queryFn: () => call<DoctorDetail>("GET", `/api/v1/doctors/${id}`) });
}

export function useSaveDoctor() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: DoctorInput }) =>
      id ? call<DoctorDetail>("PUT", `/api/v1/doctors/${id}`, { body }) : call<DoctorDetail>("POST", "/api/v1/doctors", { body }),
    onSuccess: invalidate,
  });
}

export function useDeleteDoctor() {
  const invalidate = useInvalidateAll();
  return useMutation({ mutationFn: (id: string) => call<{ mode: "deleted" | "archived" }>("DELETE", `/api/v1/doctors/${id}`), onSuccess: invalidate });
}

export interface LinkableUser {
  id: string;
  fullName: string;
  email: string;
  doctorId: string | null;
}

export function useLinkableUsers(enabled: boolean) {
  return useQuery({ queryKey: ["doctors", "users"], enabled, queryFn: () => call<LinkableUser[]>("GET", "/api/v1/doctors/users") });
}

/** Upload a photo (multipart) and get the stored image back. */
export async function uploadDoctorPhoto(file: File, altText: Record<string, string>): Promise<CmsMedia> {
  const post = () => {
    const form = new FormData();
    form.append("file", file);
    form.append("altText", JSON.stringify(altText));
    return fetch("/api/v1/doctors/photos", { method: "POST", body: form, credentials: "include" });
  };
  let res = await post();
  if (res.status === 401 && (await refreshSession())) res = await post();
  const body = (await res.json().catch(() => null)) as { success: boolean; data?: CmsMedia; error?: { code: string; message: string; details?: unknown } } | null;
  if (res.ok && body?.success && body.data) return body.data;
  if (body?.error) throw new ApiError(res.status, body.error.code, body.error.message, body.error.details);
  throw new ApiError(res.status, "INTERNAL", "errors.internal");
}

// ───────────── Specialties ─────────────

export function useSpecialties() {
  return useQuery({ queryKey: ["specialties"], queryFn: () => call<SpecialtyView[]>("GET", "/api/v1/doctors/specialties"), staleTime: 60_000 });
}

export function useSaveSpecialty() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: SpecialtyInput }) =>
      id ? call<SpecialtyView>("PUT", `/api/v1/doctors/specialties/${id}`, { body }) : call<SpecialtyView>("POST", "/api/v1/doctors/specialties", { body }),
    onSuccess: invalidate,
  });
}

export function useDeleteSpecialty() {
  const invalidate = useInvalidateAll();
  return useMutation({ mutationFn: (id: string) => call("DELETE", `/api/v1/doctors/specialties/${id}`), onSuccess: invalidate });
}

// ───────────── Clinic services ─────────────

export function useServiceList(query: Partial<ServiceListQuery>) {
  return useQuery({
    queryKey: ["services", "list", query],
    queryFn: () => send<ServiceView[]>("GET", "/api/v1/services", { query: clean(query) }),
    placeholderData: keepPreviousData,
  });
}

/** All active services (pickers). */
export function useAllServices() {
  return useQuery({
    queryKey: ["services", "all"],
    queryFn: async () => (await send<ServiceView[]>("GET", "/api/v1/services", { query: { status: "active", pageSize: 100 } })).data,
    staleTime: 60_000,
  });
}

export function useServiceCategories() {
  return useQuery({ queryKey: ["services", "categories"], queryFn: () => call<string[]>("GET", "/api/v1/services/categories"), staleTime: 60_000 });
}

export function useSaveService() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: PricedServiceInput }) =>
      id ? call<ServiceView>("PUT", `/api/v1/services/${id}`, { body }) : call<ServiceView>("POST", "/api/v1/services", { body }),
    onSuccess: invalidate,
  });
}

export function useDeleteService() {
  const invalidate = useInvalidateAll();
  return useMutation({ mutationFn: (id: string) => call<{ mode: "deleted" | "archived" }>("DELETE", `/api/v1/services/${id}`), onSuccess: invalidate });
}
