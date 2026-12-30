"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FaChevronLeft, FaChevronRight, FaRegCalendar } from "react-icons/fa6";
import { formatDigits, LOCALE_INFO, type Locale } from "@arya-hms/shared";
import { addDaysIso, isoToCal, monthGrid, shiftMonth, todayIso, weekdayOfIso, type CalendarKind } from "@/lib/calendar";

interface Props {
  id: string;
  value: string; // ISO "YYYY-MM-DD" or ""
  onChange: (iso: string) => void;
  /** Days that can be chosen: from today (Kabul) for this many days. */
  maxDaysAhead?: number;
  /** Also allow this many days before today (default 0: from today). */
  minDaysBack?: number;
  invalid?: boolean;
  describedBy?: string;
  /** Extra days that cannot be chosen (for example days the doctor does not work). */
  isDisabled?: (iso: string) => boolean;
}

/**
 * Accessible date picker. Dari and Pashto use the Solar Hijri calendar (Saturday-first week), English uses the
 * Gregorian calendar. Keyboard: arrows move by day/week, PageUp/PageDown by month, Home/End to the week edges,
 * Enter selects, Escape closes.
 */
export function CalendarPicker({ id, value, onChange, maxDaysAhead = 180, minDaysBack = 0, invalid, describedBy, isDisabled }: Props) {
  const t = useTranslations("calendar");
  const locale = useLocale() as Locale;
  const kind: CalendarKind = LOCALE_INFO[locale].calendar;
  const weekStart = kind === "persian" ? 6 : 0;
  const digits = locale === "en" ? "latin" : "persian";
  const num = (n: number | string) => formatDigits(String(n), digits);

  const today = todayIso();
  const min = addDaysIso(today, -minDaysBack);
  const max = addDaysIso(today, maxDaysAhead);
  const [open, setOpen] = useState(false);
  const clamp = (iso: string) => (iso < min ? min : iso > max ? max : iso);
  const [focus, setFocus] = useState(value || today);
  const start = isoToCal(value || today, kind);
  const [view, setView] = useState({ y: start.y, m: start.m });
  const trigger = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLTableElement>(null);
  const dialogId = useId();
  const titleId = useId();

  const months = t.raw("months") as string[];
  const weekdays = t.raw("weekdays") as string[];
  const weekdaysShort = t.raw("weekdaysShort") as string[];

  const label = (iso: string) => {
    const c = isoToCal(iso, kind);
    const separator = locale === "en" ? ", " : "، ";
    return `${weekdays[weekdayOfIso(iso)]}${separator}${num(c.d)} ${months[c.m - 1]} ${num(c.y)}`;
  };

  const rows = useMemo(() => monthGrid(view.y, view.m, kind, weekStart), [view, kind, weekStart]);
  const order = Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7);

  // Move keyboard focus to the focused day while the dialog is open.
  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => grid.current?.querySelector<HTMLButtonElement>(`[data-iso="${focus}"]`)?.focus());
  }, [focus, open, view]);

  /** Focus a day and show its month. */
  const moveTo = (iso: string) => {
    const next = clamp(iso);
    const c = isoToCal(next, kind);
    setFocus(next);
    setView({ y: c.y, m: c.m });
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const root = document.getElementById(dialogId);
      if (root && !root.contains(e.target as Node) && !trigger.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, dialogId]);

  const choose = (iso: string) => {
    if (isDisabled?.(iso)) return;
    onChange(iso);
    setOpen(false);
    trigger.current?.focus();
  };

  const onKey = (e: React.KeyboardEvent) => {
    const rtl = LOCALE_INFO[locale].dir === "rtl";
    const moves: Record<string, number> = {
      ArrowLeft: rtl ? 1 : -1,
      ArrowRight: rtl ? -1 : 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    if (e.key in moves) {
      e.preventDefault();
      moveTo(addDaysIso(focus, moves[e.key]!));
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      moveTo(addDaysIso(focus, e.key === "PageUp" ? -30 : 30));
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const offset = (weekdayOfIso(focus) - weekStart + 7) % 7;
      moveTo(addDaysIso(focus, e.key === "Home" ? -offset : 6 - offset));
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    }
  };

  const go = (delta: number) => {
    const next = shiftMonth(view.y, view.m, delta);
    setView(next);
  };

  return (
    <div className="relative">
      <button
        ref={trigger}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={dialogId}
        aria-describedby={describedBy}
        onClick={() => {
          moveTo(value || today);
          setOpen((o) => !o);
        }}
        className={`mt-1 flex w-full items-center justify-between gap-3 border-b bg-transparent py-2.5 text-start outline-none transition-colors focus:border-blue ${
          invalid ? "border-red-500" : "border-border"
        } ${value ? "text-foreground" : "text-muted"}`}
      >
        <span>{value ? label(value) : t("choose")}</span>
        <FaRegCalendar aria-hidden="true" className="shrink-0 text-primary" />
      </button>

      {open && (
        <div
          id={dialogId}
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          onKeyDown={onKey}
          className="absolute start-0 top-full z-40 mt-2 w-[20rem] max-w-[calc(100vw-3rem)] rounded-3xl bg-white p-4 text-navy shadow-2xl shadow-navy/20 ring-1 ring-navy/5"
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label={t("previousMonth")}
              className="grid h-9 w-9 place-items-center rounded-full hover:bg-lavender-light"
            >
              <FaChevronLeft aria-hidden="true" className="rtl:-scale-x-100" />
            </button>
            <p id={titleId} aria-live="polite" className="font-semibold">
              {months[view.m - 1]} {num(view.y)}
            </p>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label={t("nextMonth")}
              className="grid h-9 w-9 place-items-center rounded-full hover:bg-lavender-light"
            >
              <FaChevronRight aria-hidden="true" className="rtl:-scale-x-100" />
            </button>
          </div>

          <table ref={grid} role="grid" aria-labelledby={titleId} className="mt-3 w-full table-fixed text-center text-sm">
            <thead>
              <tr>
                {order.map((wd) => (
                  <th key={wd} scope="col" className="pb-2 text-xs font-medium text-gray">
                    <abbr title={weekdays[wd]} className="no-underline">
                      {weekdaysShort[wd]}
                    </abbr>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  {row.map((iso, c) => {
                    if (!iso) return <td key={c} />;
                    const disabled = iso < min || iso > max || !!isDisabled?.(iso);
                    const selected = iso === value;
                    const isToday = iso === today;
                    return (
                      <td key={iso} className="p-0.5">
                        <button
                          type="button"
                          data-iso={iso}
                          tabIndex={iso === focus ? 0 : -1}
                          disabled={disabled}
                          aria-label={label(iso)}
                          aria-pressed={selected}
                          aria-current={isToday ? "date" : undefined}
                          onClick={() => choose(iso)}
                          onFocus={() => setFocus(iso)}
                          className={`h-9 w-full rounded-full transition-colors disabled:cursor-not-allowed disabled:text-navy/25 ${
                            selected
                              ? "bg-blue font-semibold text-white"
                              : isToday
                                ? "font-semibold text-blue ring-1 ring-blue/40 hover:bg-lavender-light"
                                : "hover:bg-lavender-light"
                          }`}
                        >
                          {num(isoToCal(iso, kind).d)}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-3 flex justify-between border-t border-navy/10 pt-3 text-sm">
            <button type="button" onClick={() => choose(today)} className="rounded-full px-3 py-1.5 font-medium text-blue hover:bg-lavender-light">
              {t("today")}
            </button>
            {value ? (
              <button
                type="button"
                onClick={() => choose("")}
                className="rounded-full px-3 py-1.5 text-gray hover:bg-lavender-light hover:text-navy"
              >
                {t("clear")}
              </button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
