"use client";

import { useTranslations } from "next-intl";
import { FaCircleExclamation, FaRegFolderOpen } from "react-icons/fa6";
import { useRuntimeMessage } from "@/lib/use-message";
import { Button } from "./button";

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-xl bg-[var(--well)] ${className}`} />;
}

/** Placeholder rows while a list or form is loading. */
export function LoadingBlock({ rows = 4 }: { rows?: number }) {
  const t = useTranslations("common");
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{t("loading")}</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}

export function EmptyState({ title, text, action }: { title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-[18px] border border-dashed border-border-strong px-6 py-12 text-center">
      <FaRegFolderOpen aria-hidden="true" className="text-3xl text-muted" />
      <p className="font-medium">{title}</p>
      {text ? <p className="max-w-sm text-sm text-muted">{text}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const t = useTranslations("common");
  const message = useRuntimeMessage();
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-3 rounded-2xl bg-danger-surface px-6 py-10 text-center">
      <FaCircleExclamation aria-hidden="true" className="text-2xl text-danger" />
      <p className="text-danger">{message(error)}</p>
      {onRetry ? (
        <Button size="sm" onClick={onRetry}>
          {t("retry")}
        </Button>
      ) : null}
    </div>
  );
}
