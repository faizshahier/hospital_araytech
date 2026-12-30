"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { FaArrowUpRightFromSquare, FaCloudArrowUp, FaLock } from "react-icons/fa6";
import { PERMISSIONS } from "@arya-hms/shared";
import { Link, usePathname } from "@/i18n/navigation";
import { useMe } from "@/lib/api/auth";
import { useCmsOverview, usePublish } from "@/lib/api/cms";
import { useRuntimeMessage } from "@/lib/use-message";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Dialog } from "../ui/dialog";
import { Input, Label } from "../ui/field";
import { useToast } from "../ui/toast";

const TABS = [
  { key: "overview", href: "/admin/website" },
  { key: "pages", href: "/admin/website/pages" },
  { key: "services", href: "/admin/website/services" },
  { key: "faq", href: "/admin/website/faq" },
  { key: "credentials", href: "/admin/website/credentials" },
  { key: "media", href: "/admin/website/media" },
  { key: "clinic", href: "/admin/website/clinic" },
] as const;

/** Opens the website in preview mode (unpublished drafts) in a new tab. */
export function previewHref(locale: string, path = "/") {
  return `/api/preview?path=${encodeURIComponent(`/${locale}${path === "/" ? "" : path}`)}`;
}

export function PublishButton() {
  const t = useTranslations("cms");
  const message = useRuntimeMessage();
  const toast = useToast();
  const publish = usePublish();
  const overview = useCmsOverview();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const pending = overview.data?.pendingChanges ?? 0;

  const confirm = async () => {
    try {
      await publish.mutateAsync(note);
      toast("success", t("published"));
      setOpen(false);
      setNote("");
    } catch {
      /* shown in the dialog */
    }
  };

  return (
    <>
      <Button variant="primary" icon={<FaCloudArrowUp aria-hidden="true" />} onClick={() => setOpen(true)} disabled={!pending}>
        {t("publish")}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t("publishTitle")}
        description={t("publishHelp", { count: pending })}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>{t("cancel")}</Button>
            <Button variant="primary" onClick={confirm} loading={publish.isPending}>
              {t("publishNow")}
            </Button>
          </>
        }
      >
        <Label htmlFor="publish-note">{t("publishNote")}</Label>
        <Input id="publish-note" data-autofocus value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder={t("publishNotePlaceholder")} />
        {publish.error ? (
          <p role="alert" className="mt-3 text-sm text-danger">
            {message(publish.error)}
          </p>
        ) : null}
      </Dialog>
    </>
  );
}

/** Frame of every website-CMS screen: sub-menu + a sticky status bar with Preview and Publish. */
export function WebsiteFrame({ children }: { children: React.ReactNode }) {
  const t = useTranslations("cms");
  const locale = useLocale();
  const pathname = usePathname();
  const me = useMe();
  const canEdit = me.data?.permissions.includes(PERMISSIONS.CMS_EDIT);
  const canPublish = me.data?.permissions.includes(PERMISSIONS.CMS_PUBLISH);
  const overview = useCmsOverview();

  if (me.data && !canEdit) {
    return (
      <Card className="mx-auto max-w-lg text-center">
        <FaLock aria-hidden="true" className="mx-auto text-2xl text-muted" />
        <p className="mt-3">{t("noAccess")}</p>
      </Card>
    );
  }

  const pending = overview.data?.pendingChanges ?? 0;
  return (
    <div className="mx-auto max-w-6xl">
      <div className="glass sticky top-[5.25rem] z-20 mb-6 flex flex-wrap items-center gap-3 rounded-3xl px-4 py-3">
        <nav aria-label={t("menu")} className="flex min-w-0 flex-1 flex-wrap gap-1">
          {TABS.map((tab) => {
            const active = tab.href === "/admin/website" ? pathname === tab.href : pathname.startsWith(tab.href);
            return (
              <Link
                key={tab.key}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium transition ${
                  active ? "bg-primary text-primary-foreground shadow" : "text-muted hover:bg-foreground/10 hover:text-foreground"
                }`}
              >
                {t(`tabs.${tab.key}`)}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2">
          {overview.data ? (
            <Badge tone={pending ? "warning" : "success"}>{pending ? t("pendingCount", { count: pending }) : t("upToDate")}</Badge>
          ) : null}
          <a
            href={previewHref(locale)}
            target="_blank"
            rel="noopener"
            className="glass-subtle inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-medium hover:bg-foreground/10"
          >
            <FaArrowUpRightFromSquare aria-hidden="true" className="rtl:-scale-x-100" /> {t("preview")}
          </a>
          {canPublish ? <PublishButton /> : null}
        </div>
      </div>
      {children}
    </div>
  );
}
