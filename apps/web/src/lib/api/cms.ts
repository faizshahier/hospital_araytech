"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CmsDocument,
  CmsMedia,
  CmsOverview,
  CmsRevisionSummary,
  CredentialInput,
  CropInput,
  FaqInput,
  LocalizedText,
  ServiceInput,
  SiteSettingKey,
  UpdateMediaInput,
  UpdateSectionInput,
  UpdateSeoInput,
} from "@arya-hms/shared";
import { ApiError, api, refreshSession, unwrap } from "./client";

export const cmsKeys = {
  document: ["cms", "document"] as const,
  overview: ["cms", "overview"] as const,
  media: ["cms", "media"] as const,
  revisions: ["cms", "revisions"] as const,
  requests: ["appointment-requests", "pending"] as const,
};

/* The generated client has no response types for these endpoints yet, so bodies are passed through as-is. */
/* eslint-disable @typescript-eslint/no-explicit-any */
const anyApi = api as any;
const call = <T>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, opts?: { body?: unknown; params?: unknown }) =>
  unwrap<T>(anyApi[method](path, opts));
/* eslint-enable @typescript-eslint/no-explicit-any */

export function useCmsDocument() {
  return useQuery({ queryKey: cmsKeys.document, queryFn: () => call<CmsDocument>("GET", "/api/v1/cms/document") });
}

export function useCmsOverview() {
  return useQuery({ queryKey: cmsKeys.overview, queryFn: () => call<CmsOverview>("GET", "/api/v1/cms/overview") });
}

export function useMediaLibrary() {
  return useQuery({ queryKey: cmsKeys.media, queryFn: () => call<CmsMedia[]>("GET", "/api/v1/cms/media") });
}

export function useRevisions() {
  return useQuery({ queryKey: cmsKeys.revisions, queryFn: () => call<CmsRevisionSummary[]>("GET", "/api/v1/cms/revisions") });
}

export interface WebsiteRequest {
  id: string;
  requestNo: string;
  fullName: string;
  phone: string;
  preferredDate: string | null;
  preferredTime: string | null;
  reason: string | null;
  notes: string | null;
  locale: string;
  status: string;
  createdAt: string;
}

export function usePendingRequests(enabled: boolean) {
  return useQuery({
    queryKey: cmsKeys.requests,
    enabled,
    queryFn: () => call<WebsiteRequest[]>("GET", "/api/v1/appointment-requests", { params: { query: { status: "pending", pageSize: 10 } } }),
  });
}

/** Every draft change refreshes the document and the "unpublished changes" count. */
function useCmsMutation<V, R = unknown>(fn: (v: V) => Promise<R>, extraKeys: readonly (readonly string[])[] = []) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all([cmsKeys.document, cmsKeys.overview, ...extraKeys].map((queryKey) => qc.invalidateQueries({ queryKey })));
    },
  });
}

export const useSaveSection = () =>
  useCmsMutation(({ id, body }: { id: string; body: UpdateSectionInput }) => call("PATCH", `/api/v1/cms/sections/${id}`, { body }));

export const useReorderSections = () =>
  useCmsMutation(({ pageId, ids }: { pageId: string; ids: string[] }) => call("POST", `/api/v1/cms/pages/${pageId}/sections/reorder`, { body: { ids } }));

export const useSaveSeo = () =>
  useCmsMutation(({ pageId, body }: { pageId: string; body: UpdateSeoInput }) => call("PATCH", `/api/v1/cms/pages/${pageId}/seo`, { body }));

type Collection = "services" | "faqs" | "credentials";
type CollectionBody = { services: ServiceInput; faqs: FaqInput; credentials: CredentialInput };

export const useSaveItem = <C extends Collection>(collection: C) =>
  useCmsMutation(({ id, body }: { id: string | null; body: CollectionBody[C] }) =>
    id ? call("PATCH", `/api/v1/cms/${collection}/${id}`, { body }) : call("POST", `/api/v1/cms/${collection}`, { body }),
  );

export const useDeleteItem = (collection: Collection) => useCmsMutation((id: string) => call("DELETE", `/api/v1/cms/${collection}/${id}`));

export const useReorderItems = (collection: Collection) =>
  useCmsMutation((ids: string[]) => call("POST", `/api/v1/cms/${collection}/reorder`, { body: { ids } }));

export const useSaveSetting = () =>
  useCmsMutation(({ key, value }: { key: SiteSettingKey; value: unknown }) => call("PATCH", `/api/v1/cms/settings/${key}`, { body: value }));

export const usePublish = () =>
  useCmsMutation((note: string) => call<CmsRevisionSummary>("POST", "/api/v1/cms/publish", { body: { note } }), [cmsKeys.revisions]);

export const useRestore = () =>
  useCmsMutation((id: string) => call<CmsRevisionSummary>("POST", `/api/v1/cms/revisions/${id}/restore`), [cmsKeys.revisions, cmsKeys.media]);

export const useUpdateMedia = () =>
  useCmsMutation(({ id, body }: { id: string; body: UpdateMediaInput }) => call<CmsMedia>("PATCH", `/api/v1/cms/media/${id}`, { body }), [cmsKeys.media]);

export const useDeleteMedia = () => useCmsMutation((id: string) => call("DELETE", `/api/v1/cms/media/${id}`), [cmsKeys.media]);

/** Multipart upload (the typed client does not build form data), with one session refresh on 401. */
async function postMedia(file: File, altText: LocalizedText, crop: CropInput | null): Promise<CmsMedia> {
  const send = () => {
    const form = new FormData();
    form.append("file", file);
    form.append("altText", JSON.stringify(altText));
    if (crop) form.append("crop", JSON.stringify(crop));
    return fetch("/api/v1/cms/media", { method: "POST", body: form, credentials: "include" });
  };
  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && (await refreshSession())) res = await send();
  } catch {
    throw new ApiError(0, "NETWORK", "errors.network");
  }
  const body = (await res.json().catch(() => null)) as
    | { success: true; data: CmsMedia }
    | { success: false; error: { code: string; message: string; details?: unknown } }
    | null;
  if (res.ok && body?.success) return body.data;
  if (body && !body.success) throw new ApiError(res.status, body.error.code, body.error.message, body.error.details);
  throw new ApiError(res.status, "INTERNAL", "errors.internal");
}

export const useUploadMedia = () =>
  useCmsMutation(
    ({ file, altText, crop }: { file: File; altText: LocalizedText; crop: CropInput | null }) => postMedia(file, altText, crop),
    [cmsKeys.media],
  );
