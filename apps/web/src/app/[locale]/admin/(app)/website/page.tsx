"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { FaClockRotateLeft, FaInbox, FaTriangleExclamation } from "react-icons/fa6";
import { PERMISSIONS, formatDate, formatDigits, isoToCalLabel, type Locale } from "./overview-helpers";
import { useMe } from "@/lib/api/auth";
import { useCmsOverview, usePendingRequests, useRestore, useRevisions } from "@/lib/api/cms";
import { useRuntimeMessage } from "@/lib/use-message";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/admin/ui/card";
import { Dialog } from "@/components/admin/ui/dialog";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/admin/ui/states";
import { useToast } from "@/components/admin/ui/toast";

export default function WebsiteOverviewPage() {
  const t = useTranslations("cms");
  const message = useRuntimeMessage();
  const toast = useToast();
  const locale = useLocale() as Locale;
  const me = useMe();
  const perms = me.data?.permissions ?? [];
  const canPublish = perms.includes(PERMISSIONS.CMS_PUBLISH);
  const canSeeRequests = perms.includes(PERMISSIONS.APPOINTMENTS_READ) || perms.includes(PERMISSIONS.APPOINTMENTS_CREATE);
  const overview = useCmsOverview();
  const revisions = useRevisions();
  const requests = usePendingRequests(canSeeRequests);
  const restore = useRestore();
  const [restoring, setRestoring] = useState<string | null>(null);
  const digits = me.data?.digitStyle ?? (locale === "en" ? "latin" : "persian");
  const when = (iso: string) => formatDate(new Date(iso), locale, { withTime: true, digits });

  const doRestore = async () => {
    if (!restoring) return;
    try {
      await restore.mutateAsync(restoring);
      toast("success", t("restored"));
      setRestoring(null);
    } catch {
      /* shown in the dialog */
    }
  };

  return (
    <>
      <PageHeader title={t("title")} description={t("intro")} />

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title={t("status")} />
          {overview.isPending ? (
            <LoadingBlock rows={2} />
          ) : overview.isError ? (
            <ErrorState error={overview.error} onRetry={() => overview.refetch()} />
          ) : (
            <>
              <dl className="grid gap-4 sm:grid-cols-3">
                <div className="glass-subtle rounded-2xl p-4">
                  <dt className="text-sm text-muted">{t("pendingChanges")}</dt>
                  <dd className="mt-1 text-2xl font-semibold">{formatDigits(overview.data.pendingChanges, digits)}</dd>
                </div>
                <div className="glass-subtle rounded-2xl p-4">
                  <dt className="text-sm text-muted">{t("missingTranslations")}</dt>
                  <dd className="mt-1 flex items-center gap-2 text-2xl font-semibold">
                    {formatDigits(overview.data.missingTranslations, digits)}
                    {overview.data.missingTranslations ? <FaTriangleExclamation aria-hidden="true" className="text-base text-amber-500" /> : null}
                  </dd>
                </div>
                <div className="glass-subtle rounded-2xl p-4">
                  <dt className="text-sm text-muted">{t("lastPublished")}</dt>
                  <dd className="mt-1 font-medium">{overview.data.lastPublishedAt ? when(overview.data.lastPublishedAt) : t("never")}</dd>
                </div>
              </dl>
              <h3 className="mt-6 text-sm font-semibold">{t("changesToPublish")}</h3>
              {overview.data.changed.length ? (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {overview.data.changed.slice(0, 30).map((c) => (
                    <li key={`${c.kind}-${c.id}`}>
                      <Badge tone="warning">
                        {t(`kinds.${c.kind}` as "kinds.section")}: <span dir="auto">{c.label}</span>
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted">{t("nothingToPublish")}</p>
              )}
            </>
          )}
        </Card>

        <Card>
          <CardHeader title={t("counts")} />
          {overview.data ? (
            <ul className="space-y-2 text-sm">
              {(["pages", "services", "faqs", "credentials", "media"] as const).map((k) => (
                <li key={k} className="flex justify-between border-b border-border pb-2 last:border-0">
                  <span className="text-muted">{t(`countLabels.${k}`)}</span>
                  <span className="font-semibold">{formatDigits(overview.data.counts[k], digits)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <LoadingBlock rows={3} />
          )}
        </Card>

        <Card className="lg:col-span-2" aria-labelledby="history-heading">
          <CardHeader id="history-heading" title={t("history")} description={t("historyHelp")} />
          {revisions.isPending ? (
            <LoadingBlock rows={3} />
          ) : revisions.isError ? (
            <ErrorState error={revisions.error} onRetry={() => revisions.refetch()} />
          ) : revisions.data.length === 0 ? (
            <EmptyState title={t("noHistory")} text={t("noHistoryText")} />
          ) : (
            <ul className="divide-y divide-border">
              {revisions.data.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {when(r.createdAt)} {r.isCurrent ? <Badge tone="success">{t("live")}</Badge> : null}
                    </p>
                    <p className="truncate text-sm text-muted">
                      {r.createdBy ?? "—"}
                      {r.note ? ` · ${r.note.startsWith("↺") ? t("restoredFrom", { date: when(r.note.slice(2)) }) : r.note}` : ""}
                    </p>
                  </div>
                  {canPublish && !r.isCurrent ? (
                    <Button size="sm" icon={<FaClockRotateLeft aria-hidden="true" />} onClick={() => setRestoring(r.id)}>
                      {t("restore")}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>

        {canSeeRequests ? (
          <Card aria-labelledby="requests-heading">
            <CardHeader id="requests-heading" title={t("websiteRequests")} description={t("websiteRequestsHelp")} />
            {requests.isPending ? (
              <LoadingBlock rows={3} />
            ) : requests.isError ? (
              <ErrorState error={requests.error} onRetry={() => requests.refetch()} />
            ) : requests.data.length === 0 ? (
              <EmptyState title={t("noRequests")} />
            ) : (
              <ul className="space-y-2">
                {requests.data.map((r) => (
                  <li key={r.id} className="glass-subtle rounded-2xl p-3 text-sm">
                    <p className="flex items-center justify-between gap-2 font-medium">
                      <span className="truncate">{r.fullName}</span>
                      <span dir="ltr" className="font-mono text-xs text-muted">
                        {r.requestNo}
                      </span>
                    </p>
                    <p className="mt-1 text-muted">
                      <span dir="ltr">{r.phone}</span>
                      {r.preferredDate ? ` · ${isoToCalLabel(r.preferredDate, locale, digits)}` : ""}
                      {r.preferredTime ? ` · ${formatDigits(r.preferredTime, digits)}` : ""}
                    </p>
                    {r.reason ? <p className="mt-1">{r.reason}</p> : null}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 flex items-center gap-2 text-xs text-muted">
              <FaInbox aria-hidden="true" /> {t("requestsPhase4")}
            </p>
          </Card>
        ) : null}
      </div>

      <Dialog
        open={!!restoring}
        onClose={() => setRestoring(null)}
        title={t("restoreTitle")}
        description={t("restoreHelp")}
        footer={
          <>
            <Button onClick={() => setRestoring(null)}>{t("cancel")}</Button>
            <Button variant="primary" onClick={doRestore} loading={restore.isPending}>
              {t("restoreNow")}
            </Button>
          </>
        }
      >
        {restore.error ? (
          <p role="alert" className="text-sm text-danger">
            {message(restore.error)}
          </p>
        ) : (
          <p className="text-sm text-muted">{t("restoreWarning")}</p>
        )}
      </Dialog>
    </>
  );
}
