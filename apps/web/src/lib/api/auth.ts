"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CurrentUser, LoginInput, UpdatePreferencesInput } from "@arya-hms/shared";
import { ApiError, api, unwrap } from "./client";

export const meQueryKey = ["auth", "me"] as const;

export function useMe() {
  return useQuery({
    queryKey: meQueryKey,
    queryFn: () => unwrap<CurrentUser>(api.GET("/api/v1/auth/me")),
    retry: (count, err) => !(err instanceof ApiError && err.status === 401) && count < 2,
    staleTime: 60_000,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: LoginInput) => unwrap<CurrentUser>(api.POST("/api/v1/auth/login", { body })),
    onSuccess: (user) => qc.setQueryData(meQueryKey, user),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap<{ loggedOut: boolean }>(api.POST("/api/v1/auth/logout")),
    onSettled: () => qc.clear(),
  });
}

export function useUpdatePreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdatePreferencesInput) =>
      unwrap<CurrentUser>(api.PATCH("/api/v1/auth/me/preferences", { body })),
    onSuccess: (user) => qc.setQueryData(meQueryKey, user),
  });
}
