"use client";

import { useTranslations } from "next-intl";
import { Button } from "./button";
import { Dialog } from "./dialog";

/** "Are you sure?" before a destructive or important action. */
export function ConfirmDialog({
  open,
  title,
  text,
  confirmLabel,
  tone = "danger",
  loading,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  text: React.ReactNode;
  confirmLabel: string;
  tone?: "danger" | "primary";
  loading?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("common");
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button onClick={onClose} data-autofocus>
            {t("cancel")}
          </Button>
          <Button variant={tone} loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-sm leading-relaxed">{text}</div>
      {error ? (
        <p role="alert" className="mt-3 rounded-xl bg-danger-surface px-4 py-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}
