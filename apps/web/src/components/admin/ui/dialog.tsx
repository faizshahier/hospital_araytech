"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef } from "react";
import { FaXmark } from "react-icons/fa6";
import { IconButton } from "./button";

/**
 * Modal dialog on the native <dialog> element: focus is trapped, Escape closes it, focus returns to the
 * element that opened it. Glass-strong panel over a dimmed, blurred page.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "md" | "lg" | "xl";
}) {
  const t = useTranslations("common");
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      // Focus the field marked data-autofocus (otherwise the browser focuses the close button).
      requestAnimationFrame(() => el.querySelector<HTMLElement>("[data-autofocus]")?.focus());
    }
    if (!open && el.open) el.close();
  }, [open]);

  const width = size === "xl" ? "max-w-5xl" : size === "lg" ? "max-w-3xl" : "max-w-lg";

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={`glass-strong m-auto w-[calc(100vw-2rem)] ${width} rounded-[28px] p-0 text-foreground backdrop:bg-[rgb(14_15_40/0.3)] backdrop:backdrop-blur-[6px]`}
    >
      {open ? (
        <div className="flex max-h-[85dvh] flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-5">
            <div>
              <h2 id={titleId} className="text-xl font-bold tracking-[-0.02em]">
                {title}
              </h2>
              {description ? (
                <p id={descId} className="mt-1 text-sm text-muted">
                  {description}
                </p>
              ) : null}
            </div>
            <IconButton label={t("close")} onClick={onClose}>
              <FaXmark aria-hidden="true" />
            </IconButton>
          </div>
          <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
          {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-border px-6 py-4">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
