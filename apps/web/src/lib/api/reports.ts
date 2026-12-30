"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DashboardView, ExportRequestInput, ExportView, Locale, ReportDocument, ReportType } from "@arya-hms/shared";
import { call } from "./clinic";

export function useDashboard(locale: Locale) {
  return useQuery({
    queryKey: ["dashboard", locale],
    queryFn: () => call<DashboardView>("GET", "/api/v1/dashboard", { query: { locale } }),
    refetchInterval: 60_000,
  });
}

export function useReport(q: { type: ReportType; from: string; to: string; locale: Locale } | null) {
  return useQuery({
    queryKey: ["reports", q],
    queryFn: () => call<ReportDocument>("GET", "/api/v1/reports/run", { query: q! }),
    enabled: !!q,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

/** Polls while any export is still queued or running. */
export function useExports() {
  return useQuery({
    queryKey: ["reports", "exports"],
    queryFn: () => call<ExportView[]>("GET", "/api/v1/reports/exports"),
    refetchInterval: (q) => (q.state.data?.some((e) => e.status === "queued" || e.status === "running") ? 1500 : false),
  });
}

export function useRequestExport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ExportRequestInput) => call<ExportView>("POST", "/api/v1/reports/exports", { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["reports", "exports"] }),
  });
}

export async function downloadExport(id: string) {
  const { url } = await call<{ url: string; fileName: string }>("GET", `/api/v1/reports/exports/${id}/download`);
  window.location.assign(url);
}
