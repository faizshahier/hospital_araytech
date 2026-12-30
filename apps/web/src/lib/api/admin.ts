"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AuditRow, ClinicSettingsInput, ClinicSettingsView, CreateRoleInput, CreateUserInput, NotificationView, UpdateRoleInput, UpdateUserInput } from "@arya-hms/shared";
import { call, send } from "./clinic";

export interface UserRow {
  id: string;
  email: string;
  fullName: string;
  locale: string;
  digitStyle: string;
  theme: string;
  isActive: boolean;
  isLocked: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  roles: { id: string; key: string; name: string }[];
  extraPermissions: string[];
}

export interface RoleRow {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
  userCount: number;
}

const clean = (q: Record<string, unknown>) => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== "" && v !== undefined));

// ───────────── Users and roles ─────────────

export function useUsers(query: { q?: string; page: number; pageSize: number }) {
  return useQuery({ queryKey: ["users", query], queryFn: () => send<UserRow[]>("GET", "/api/v1/users", { query: clean(query) }), placeholderData: keepPreviousData });
}

function useUserMutation<V, R = unknown>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ["users"] }), qc.invalidateQueries({ queryKey: ["roles"] })]) });
}

export const useSaveUser = () =>
  useUserMutation(({ id, body }: { id?: string; body: CreateUserInput | UpdateUserInput }) =>
    id ? call<UserRow>("PATCH", `/api/v1/users/${id}`, { body }) : call<UserRow>("POST", "/api/v1/users", { body }),
  );
export const useResetPassword = () => useUserMutation(({ id, newPassword }: { id: string; newPassword: string }) => call("POST", `/api/v1/users/${id}/reset-password`, { body: { newPassword } }));
export const useDeleteUser = () => useUserMutation((id: string) => call("DELETE", `/api/v1/users/${id}`));

export function useRoles(enabled = true) {
  return useQuery({ queryKey: ["roles"], queryFn: () => call<RoleRow[]>("GET", "/api/v1/roles"), enabled });
}
export function usePermissionCatalog(enabled = true) {
  return useQuery({ queryKey: ["roles", "catalog"], queryFn: () => call<{ key: string; group: string }[]>("GET", "/api/v1/permissions"), enabled, staleTime: Infinity });
}
export const useSaveRole = () =>
  useUserMutation(({ id, body }: { id?: string; body: CreateRoleInput | UpdateRoleInput }) =>
    id ? call<RoleRow>("PATCH", `/api/v1/roles/${id}`, { body }) : call<RoleRow>("POST", "/api/v1/roles", { body }),
  );
export const useDeleteRole = () => useUserMutation((id: string) => call("DELETE", `/api/v1/roles/${id}`));

// ───────────── Clinic settings ─────────────

export function useClinicSettings() {
  return useQuery({ queryKey: ["settings", "clinic"], queryFn: () => call<ClinicSettingsView>("GET", "/api/v1/settings/clinic") });
}
export function useSaveClinicSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ClinicSettingsInput) => call<ClinicSettingsView>("PUT", "/api/v1/settings/clinic", { body }),
    onSuccess: (data) => qc.setQueryData(["settings", "clinic"], data),
  });
}

// ───────────── Notifications ─────────────

export function useNotifications() {
  return useQuery({
    queryKey: ["notifications"],
    queryFn: () => call<{ items: NotificationView[]; unread: number }>("GET", "/api/v1/notifications"),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}
export function useMarkNotifications() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { ids?: string[]; all?: boolean }) => call("POST", "/api/v1/notifications/read", { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
}

// ───────────── Audit ─────────────

export function useAudit(query: { source: "audit" | "activity"; action?: string; entityType?: string; from?: string; to?: string; page: number; pageSize: number }) {
  return useQuery({ queryKey: ["audit", query], queryFn: () => send<AuditRow[]>("GET", "/api/v1/audit", { query: clean(query) }), placeholderData: keepPreviousData });
}
