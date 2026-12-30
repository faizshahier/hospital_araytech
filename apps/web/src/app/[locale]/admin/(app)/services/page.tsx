"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { FaMagnifyingGlass, FaPen, FaPlus, FaTrashCan } from "react-icons/fa6";
import { PERMISSIONS, formatDigits, type Locale, type ServiceView } from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { useDeleteService, useDoctorList, useServiceCategories, useServiceList } from "@/lib/api/doctors";
import { digitsFor, doctorName, localText, serviceName } from "@/lib/format";
import { useRuntimeMessage } from "@/lib/use-message";
import { Money } from "@/components/admin/billing/money";
import { ServiceFormDialog } from "@/components/admin/services/service-form";
import { Badge } from "@/components/admin/ui/badge";
import { Button, IconButton } from "@/components/admin/ui/button";
import { Card, PageHeader } from "@/components/admin/ui/card";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { Input, Select } from "@/components/admin/ui/field";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/admin/ui/states";
import { useToast } from "@/components/admin/ui/toast";

const PAGE_SIZE = 20;

export default function ServicesPage() {
  const t = useTranslations("services");
  const locale = useLocale() as Locale;
  const me = useMe();
  const digits = digitsFor(me.data, locale);
  const canManage = !!me.data?.permissions.includes(PERMISSIONS.SERVICES_MANAGE);
  const toast = useToast();
  const message = useRuntimeMessage();
  const categories = useServiceCategories();
  const doctors = useDoctorList({ pageSize: 100 });
  const remove = useDeleteService();

  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [status, setStatus] = useState<"" | "active" | "inactive">("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<ServiceView | "new" | null>(null);
  const [deleting, setDeleting] = useState<ServiceView | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      setQ(text.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [text]);

  const list = useServiceList({ q, category, doctorId, status: status || undefined, page, pageSize: PAGE_SIZE });
  const meta = list.data?.meta;
  const num = (n: number | string) => formatDigits(String(n), digits);
  const filtered = !!(q || category || doctorId || status);
  const doctorList = doctors.data?.data ?? [];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={t("title")}
        description={t("intro")}
        actions={
          canManage ? (
            <Button variant="primary" icon={<FaPlus aria-hidden="true" />} onClick={() => setEditing("new")}>
              {t("addService")}
            </Button>
          ) : null
        }
      />
      <Card>
        <div className="mb-5 grid gap-3 md:grid-cols-[1fr_auto_auto_auto]">
          <div className="relative">
            <FaMagnifyingGlass aria-hidden="true" className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <Input type="search" aria-label={t("search")} placeholder={t("searchPlaceholder")} value={text} onChange={(e) => setText(e.target.value)} className="ps-10" />
          </div>
          <Select aria-label={t("category")} value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
            <option value="">{t("allCategories")}</option>
            {(categories.data ?? []).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <Select aria-label={t("doctor")} value={doctorId} onChange={(e) => { setDoctorId(e.target.value); setPage(1); }}>
            <option value="">{t("allDoctors")}</option>
            {doctorList.map((d) => (
              <option key={d.id} value={d.id}>
                {doctorName(d, locale)}
              </option>
            ))}
          </Select>
          <Select aria-label={t("status")} value={status} onChange={(e) => { setStatus(e.target.value as "" | "active" | "inactive"); setPage(1); }}>
            <option value="">{t("allStatuses")}</option>
            <option value="active">{t("statusActive")}</option>
            <option value="inactive">{t("statusInactive")}</option>
          </Select>
        </div>

        {list.isPending ? (
          <LoadingBlock rows={5} />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => list.refetch()} />
        ) : list.data.data.length === 0 ? (
          <EmptyState
            title={filtered ? t("noResults") : t("empty")}
            text={filtered ? t("noResultsText") : t("emptyText")}
            action={canManage && !filtered ? <Button onClick={() => setEditing("new")}>{t("addService")}</Button> : undefined}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-border text-start text-xs text-muted">
                    <th scope="col" className="py-2 pe-3 text-start font-medium">{t("service")}</th>
                    <th scope="col" className="py-2 pe-3 text-start font-medium">{t("category")}</th>
                    <th scope="col" className="py-2 pe-3 text-start font-medium">{t("doctors")}</th>
                    <th scope="col" className="py-2 pe-3 text-start font-medium">{t("duration")}</th>
                    <th scope="col" className="py-2 pe-3 text-end font-medium">{t("price")}</th>
                    <th scope="col" className="py-2 pe-3 text-start font-medium">{t("status")}</th>
                    {canManage ? <th scope="col" className="sr-only">{t("actions")}</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {list.data.data.map((s) => (
                    <tr key={s.id} className={s.isActive ? "" : "text-muted"}>
                      <td className="py-3 pe-3 align-top">
                        <b>{serviceName(s, locale)}</b>
                        <span className="block text-xs text-muted">
                          <span dir="ltr" className="font-mono">{s.code}</span>
                          {locale !== "en" ? <> · <span dir="ltr">{s.name}</span></> : null}
                        </span>
                        {localText(s.description, locale) ? <span className="mt-1 line-clamp-2 block max-w-sm text-xs text-muted">{localText(s.description, locale)}</span> : null}
                      </td>
                      <td className="py-3 pe-3 align-top">{s.category ?? "—"}</td>
                      <td className="py-3 pe-3 align-top">
                        {s.doctors.length === 0 ? (
                          <span className="text-xs text-muted">{t("anyDoctor")}</span>
                        ) : (
                          <ul className="space-y-0.5">
                            {s.doctors.map((d) => (
                              <li key={d.id} className="text-xs">
                                {doctorName(d, locale)}
                                {d.price ? (
                                  <span className="ms-1 text-muted">
                                    (<Money value={d.price} />)
                                  </span>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td className="py-3 pe-3 align-top whitespace-nowrap">{s.durationMinutes ? t("minutes", { n: num(s.durationMinutes) }) : <span className="text-xs text-muted">{t("doctorSlot")}</span>}</td>
                      <td className="py-3 pe-3 text-end align-top">
                        <Money value={s.price} strong />
                      </td>
                      <td className="py-3 pe-3 align-top">
                        <Badge tone={s.isActive ? "success" : "neutral"}>{s.isActive ? t("statusActive") : t("statusInactive")}</Badge>
                      </td>
                      {canManage ? (
                        <td className="py-3 align-top">
                          <span className="flex justify-end gap-1">
                            <IconButton label={`${t("editService")}: ${serviceName(s, locale)}`} onClick={() => setEditing(s)}>
                              <FaPen aria-hidden="true" />
                            </IconButton>
                            <IconButton
                              label={`${t("deleteService")}: ${serviceName(s, locale)}`}
                              onClick={() => {
                                setDeleteError(null);
                                setDeleting(s);
                              }}
                            >
                              <FaTrashCan aria-hidden="true" />
                            </IconButton>
                          </span>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {meta && meta.totalPages > 1 ? (
              <nav aria-label={t("pagination")} className="mt-5 flex items-center justify-between gap-3 text-sm">
                <span className="text-muted">{t("pageOf", { page: num(meta.page), total: num(meta.totalPages), count: num(meta.total) })}</span>
                <div className="flex gap-2">
                  <Button size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    {t("previous")}
                  </Button>
                  <Button size="sm" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>
                    {t("next")}
                  </Button>
                </div>
              </nav>
            ) : null}
          </>
        )}
      </Card>

      {editing ? <ServiceFormDialog service={editing === "new" ? undefined : editing} doctors={doctorList} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog
        open={!!deleting}
        title={t("deleteTitle")}
        text={deleting ? t("deleteText", { name: serviceName(deleting, locale) }) : ""}
        confirmLabel={t("deleteService")}
        loading={remove.isPending}
        error={deleteError}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            const res = await remove.mutateAsync(deleting.id);
            toast("success", res.mode === "archived" ? t("archived") : t("deleted"));
            setDeleting(null);
          } catch (err) {
            setDeleteError(message(err));
          }
        }}
      />
    </div>
  );
}
