"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { FaBell } from "react-icons/fa6";
import { formatDigits, formatMoney, type Locale, type NotificationView } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import { useMe } from "@/lib/api/auth";
import { useMarkNotifications, useNotifications } from "@/lib/api/admin";
import { dateTimeLabel, digitsFor } from "@/lib/format";

const LINKS: Record<string, string> = {
  appointment_request: "/admin/appointments",
  payment: "/admin/billing",
  report_export: "/admin/reports",
};

/** In-app staff notifications (new website booking, payment received, report ready). Polled every minute. */
export function NotificationBell({ variant = "default" }: { variant?: "default" | "dock" }) {
  const dock = variant === "dock";
  const t = useTranslations("notifications");
  const tr = useTranslations("reports.types");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const list = useNotifications();
  const mark = useMarkNotifications();
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const unread = list.data?.unread ?? 0;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!panel.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const text = (n: NotificationView) => {
    const p = n.params;
    if (n.type === "payment.received") return t("payment_received", { amount: formatMoney(String(p.amount ?? "0"), locale, { digits }), receiptNo: String(p.receiptNo ?? "") });
    if (n.type === "report.ready") {
      const type = String(p.type ?? "");
      return t("report_ready", { report: tr.has(type as "summary") ? tr(type as "summary") : type, format: String(p.format ?? "").toUpperCase() });
    }
    return t("appointment_request_created", { requestNo: String(p.requestNo ?? "") });
  };

  return (
    <div className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={id}
        aria-label={unread ? t("labelUnread", { count: unread }) : t("label")}
        onClick={() => setOpen((o) => !o)}
        className={dock ? "dock-btn" : "relative grid h-9 w-9 place-items-center rounded-full text-muted transition hover:bg-[var(--well)] hover:text-foreground"}
      >
        <FaBell aria-hidden="true" />
        {dock ? <span className="dock-tip">{t("title")}</span> : null}
        {unread ? (
          <span aria-hidden="true" className={`absolute grid min-w-5 place-items-center rounded-full bg-[#d9442b] px-1 text-[10px] font-bold leading-5 text-white ${dock ? "end-0 top-0 shadow-[0_0_0_2px_var(--dock-bg)]" : "-end-0.5 -top-0.5"}`}>
            {formatDigits(unread > 99 ? "99+" : String(unread), digits)}
          </span>
        ) : null}
      </button>
      {open ? (
        <div ref={panel} id={id} role="dialog" aria-label={t("title")} className={`glass-strong z-50 w-[min(22rem,calc(100vw-1.5rem))] rounded-[22px] p-2 text-foreground ${
            dock
              ? "fixed inset-x-3 bottom-[calc(max(12px,env(safe-area-inset-bottom))+72px)] mx-auto lg:absolute lg:inset-x-auto lg:bottom-auto lg:start-[calc(100%+14px)] lg:top-1/2 lg:mx-0 lg:-translate-y-1/2"
              : "absolute end-0 top-11"
          }`}>
          <div className="flex items-center justify-between px-2 py-1.5">
            <h2 className="text-sm font-semibold">{t("title")}</h2>
            {unread ? (
              <button type="button" className="text-xs font-semibold text-accent hover:underline" onClick={() => mark.mutate({ all: true })}>
                {t("markAll")}
              </button>
            ) : null}
          </div>
          {!list.data?.items.length ? (
            <p className="px-2 py-6 text-center text-sm text-muted">{t("empty")}</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {list.data.items.map((n) => {
                const href = n.entityType ? LINKS[n.entityType] : undefined;
                const body = (
                  <>
                    <span className={`block text-sm ${n.readAt ? "text-muted" : "font-medium"}`}>{text(n)}</span>
                    <span className="block text-xs text-muted">{dateTimeLabel(n.createdAt, locale, digits)}</span>
                  </>
                );
                const onClick = () => {
                  if (!n.readAt) mark.mutate({ ids: [n.id] });
                  setOpen(false);
                };
                return (
                  <li key={n.id} className="relative">
                    {!n.readAt ? <span aria-hidden="true" className="absolute start-1 top-4 h-1.5 w-1.5 rounded-full bg-accent" /> : null}
                    {href ? (
                      <Link href={href} onClick={onClick} className="block rounded-xl px-4 py-2 hover:bg-[var(--well)]">
                        {body}
                      </Link>
                    ) : (
                      <button type="button" onClick={onClick} className="block w-full rounded-xl px-4 py-2 text-start hover:bg-[var(--well)]">
                        {body}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
