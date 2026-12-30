"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { FaChevronLeft, FaChevronRight, FaPlus } from "react-icons/fa6";
import {
  LOCALE_INFO,
  PERMISSIONS,
  formatDigits,
  gregorianMonthRange,
  jalaliMonthRange,
  type AppointmentView,
  type DoctorView,
  type Locale,
} from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { useAppointments, useDoctors, useReschedule } from "@/lib/api/clinic";
import { isoToCal } from "@/lib/calendar";
import { addDays, dayLabel, digitsFor, doctorName, kabulDate, kabulInstant, kabulMinute, minuteLabel, monthLabel, patientName, timeLabel, weekStart, weekdayOf } from "@/lib/format";
import { useRuntimeMessage } from "@/lib/use-message";
import { Button, IconButton } from "../ui/button";
import { Card } from "../ui/card";
import { Label } from "../ui/field";
import { ErrorState, Skeleton } from "../ui/states";
import { Tabs } from "../ui/tabs";
import { useToast } from "../ui/toast";
import { AppointmentDetailsDialog, DoctorSelect, NewAppointmentDialog } from "./appointment-dialogs";
import { STATUS_BLOCK } from "./status-badge";

type View = "day" | "week" | "month";
const PX_PER_MIN = 1.6;
const MOVABLE = new Set(["scheduled", "confirmed"]);

interface Column {
  key: string;
  date: string;
  doctor: DoctorView | null;
  title: string;
}

function hoursOf(doctors: DoctorView[]) {
  let start = 8 * 60;
  let end = 17 * 60;
  const blocks = doctors.flatMap((d) => d.schedule.filter((s) => s.isActive));
  if (blocks.length) {
    start = Math.min(...blocks.map((b) => b.startMinute));
    end = Math.max(...blocks.map((b) => b.endMinute));
  }
  return { start: Math.floor(start / 60) * 60, end: Math.ceil(end / 60) * 60 };
}

export function AppointmentCalendar({ todayDate }: { todayDate: string }) {
  const t = useTranslations("appointments");
  const tc = useTranslations("calendar");
  const locale = useLocale() as Locale;
  const me = useMe();
  const digits = digitsFor(me.data, locale);
  const toast = useToast();
  const message = useRuntimeMessage();
  const perms = me.data?.permissions ?? [];
  const canCreate = perms.includes(PERMISSIONS.APPOINTMENTS_CREATE);
  const canMove = perms.includes(PERMISSIONS.APPOINTMENTS_UPDATE) || perms.includes(PERMISSIONS.APPOINTMENTS_UPDATE_OWN);
  const doctors = useDoctors();
  const reschedule = useReschedule();
  const [view, setView] = useState<View>("day");
  const [date, setDate] = useState(todayDate);
  const [doctorId, setDoctorId] = useState("");
  const [selected, setSelected] = useState<AppointmentView | null>(null);
  const [booking, setBooking] = useState<{ doctorId?: string; date?: string; startsAt?: string } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const weekdays = tc.raw("weekdays") as string[];

  const kind = LOCALE_INFO[locale].calendar;
  const cal = isoToCal(date, kind);
  const range = useMemo(() => {
    if (view === "day") return { from: kabulInstant(date, 0), to: kabulInstant(addDays(date, 1), 0), first: date, days: 1 };
    if (view === "week") {
      const first = weekStart(date);
      return { from: kabulInstant(first, 0), to: kabulInstant(addDays(first, 7), 0), first, days: 7 };
    }
    const r = kind === "persian" ? jalaliMonthRange(cal.y, cal.m) : gregorianMonthRange(cal.y, cal.m);
    const first = kabulDate(r.start);
    return { from: r.start, to: r.end, first, days: Math.round((r.end.getTime() - r.start.getTime()) / 86_400_000) };
  }, [view, date, kind, cal.y, cal.m]);

  const allDoctors = doctors.data ?? [];
  const shownDoctors = doctorId ? allDoctors.filter((d) => d.id === doctorId) : allDoctors;
  const list = useAppointments({ from: range.from.toISOString(), to: range.to.toISOString(), doctorId: doctorId || undefined }, !!doctors.data);
  const appts = useMemo(() => list.data ?? [], [list.data]);

  const step = (dir: 1 | -1) => {
    if (view === "day") setDate(addDays(date, dir));
    else if (view === "week") setDate(addDays(date, 7 * dir));
    else setDate(addDays(dir === 1 ? kabulDate(range.to) : range.first, dir === 1 ? 0 : -1));
  };

  const title =
    view === "day"
      ? `${weekdays[weekdayOf(date)]}، ${dayLabel(date, locale, digits)}`.replace("،", locale === "en" ? "," : "،")
      : view === "week"
        ? `${dayLabel(range.first, locale, digits)} – ${dayLabel(addDays(range.first, 6), locale, digits)}`
        : monthLabel(cal.y, cal.m, locale, digits);

  const drop = async (appointmentId: string, startsAt: Date, toDoctor?: string) => {
    const a = appts.find((x) => x.id === appointmentId);
    if (!a || a.startsAt === startsAt.toISOString()) return;
    try {
      await reschedule.mutateAsync({ id: appointmentId, body: { startsAt: startsAt.toISOString(), ...(toDoctor && toDoctor !== a.doctor.id ? { doctorId: toDoctor } : {}) } });
      toast("success", t("rescheduled"));
    } catch (err) {
      toast("error", message(err));
    }
  };

  // ── Day and week: time grid ──
  const columns: Column[] =
    view === "day"
      ? shownDoctors.map((d) => ({ key: d.id, date, doctor: d, title: doctorName(d, locale) }))
      : view === "week"
        ? Array.from({ length: 7 }, (_, i) => {
            const d = addDays(range.first, i);
            return { key: d, date: d, doctor: shownDoctors.length === 1 ? shownDoctors[0]! : null, title: `${weekdays[weekdayOf(d)]} ${formatDigits(isoToCal(d, kind).d, digits)}` };
          })
        : [];
  const hours = hoursOf(shownDoctors);
  const gridMinutes = hours.end - hours.start;
  const nowMinute = kabulMinute(new Date());

  const columnAppointments = (c: Column) =>
    appts.filter((a) => kabulDate(a.startsAt) === c.date && (!c.doctor || a.doctor.id === c.doctor.id) && (view === "week" || !doctorId || a.doctor.id === doctorId));

  const inSchedule = (c: Column, minute: number) => {
    const docs = c.doctor ? [c.doctor] : shownDoctors;
    const wd = weekdayOf(c.date);
    return docs.some((d) => d.schedule.some((b) => b.isActive && b.weekday === wd && b.startMinute <= minute && minute < b.endMinute));
  };

  const slotStep = 20;
  const grid = (
    <div className="overflow-x-auto">
      <div className="grid min-w-[40rem]" style={{ gridTemplateColumns: `4rem repeat(${Math.max(columns.length, 1)}, minmax(9rem, 1fr))` }}>
        <div />
        {columns.map((c) => (
          <div key={c.key} className={`truncate px-2 pb-2 text-center text-sm font-semibold ${c.date === todayDate && view === "week" ? "text-primary" : ""}`} dir={view === "day" ? "ltr" : undefined}>
            {c.title}
          </div>
        ))}
        {/* Hour labels */}
        <div className="relative" style={{ height: gridMinutes * PX_PER_MIN }}>
          {Array.from({ length: gridMinutes / 60 + 1 }, (_, i) => (
            <span key={i} className="absolute end-2 -translate-y-1/2 text-xs text-muted" style={{ top: i * 60 * PX_PER_MIN }} dir="ltr">
              {minuteLabel(hours.start + i * 60, digits)}
            </span>
          ))}
        </div>
        {columns.map((c) => (
          <div key={c.key} className="relative border-s border-border" style={{ height: gridMinutes * PX_PER_MIN }}>
            {/* Background slots: shading outside working hours; click to book; drop target for moving. */}
            {Array.from({ length: gridMinutes / slotStep }, (_, i) => {
              const minute = hours.start + i * slotStep;
              const open = inSchedule(c, minute);
              return (
                <div
                  key={minute}
                  className={`absolute inset-x-0 border-t border-border/50 ${open ? "hover:bg-primary/10" : "bg-[repeating-linear-gradient(135deg,transparent,transparent_6px,rgb(127_127_127/0.08)_6px,rgb(127_127_127/0.08)_12px)]"} ${canCreate && open ? "cursor-pointer" : ""}`}
                  style={{ top: (minute - hours.start) * PX_PER_MIN, height: slotStep * PX_PER_MIN }}
                  onClick={() => canCreate && open && setBooking({ doctorId: c.doctor?.id, date: c.date, startsAt: kabulInstant(c.date, minute).toISOString() })}
                  onDragOver={(e) => {
                    if (dragId) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragId) void drop(dragId, kabulInstant(c.date, minute), c.doctor?.id);
                    setDragId(null);
                  }}
                />
              );
            })}
            {c.date === todayDate && nowMinute >= hours.start && nowMinute <= hours.end ? (
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-danger" style={{ top: (nowMinute - hours.start) * PX_PER_MIN }} />
            ) : null}
            {columnAppointments(c).map((a) => {
              const top = (kabulMinute(a.startsAt) - hours.start) * PX_PER_MIN;
              const height = Math.max(22, ((new Date(a.endsAt).getTime() - new Date(a.startsAt).getTime()) / 60_000) * PX_PER_MIN - 2);
              const movable = canMove && MOVABLE.has(a.status);
              return (
                <button
                  key={a.id}
                  type="button"
                  draggable={movable}
                  onDragStart={(e) => {
                    setDragId(a.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => setDragId(null)}
                  onClick={() => setSelected(a)}
                  className={`absolute inset-x-1 z-20 overflow-hidden rounded-lg px-2 py-0.5 text-start text-xs shadow-sm ${STATUS_BLOCK[a.status]} ${movable ? "cursor-grab active:cursor-grabbing" : ""}`}
                  style={{ top, height }}
                  aria-label={`${timeLabel(a.startsAt, digits)} ${patientName(a.patient, locale)} – ${t(`status.${a.status}`)}${view === "week" && !c.doctor ? ` – ${doctorName(a.doctor, locale)}` : ""}`}
                >
                  <span className="font-semibold" dir="ltr">
                    {timeLabel(a.startsAt, digits)}
                  </span>{" "}
                  <span className="truncate">{patientName(a.patient, locale)}</span>
                  {height > 34 ? <span className="block truncate text-[10px] text-muted">{t(`status.${a.status}`)}</span> : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );

  // ── Month ──
  const monthGrid = () => {
    const lead = (weekdayOf(range.first) + 1) % 7; // Saturday-first
    const cells: (string | null)[] = [...Array.from({ length: lead }, () => null), ...Array.from({ length: range.days }, (_, i) => addDays(range.first, i))];
    while (cells.length % 7) cells.push(null);
    const order = [6, 0, 1, 2, 3, 4, 5];
    return (
      <div className="grid grid-cols-7 gap-1.5 text-sm">
        {order.map((wd) => (
          <div key={wd} className="pb-1 text-center text-xs font-medium text-muted">
            {weekdays[wd]}
          </div>
        ))}
        {cells.map((d, i) => {
          if (!d) return <div key={i} />;
          const items = appts.filter((a) => kabulDate(a.startsAt) === d && a.status !== "cancelled");
          return (
            <button
              key={d}
              type="button"
              onClick={() => {
                setDate(d);
                setView("day");
              }}
              className={`glass-subtle min-h-24 rounded-xl p-1.5 text-start align-top transition hover:bg-foreground/10 ${d === todayDate ? "ring-2 ring-primary" : ""}`}
              aria-label={`${dayLabel(d, locale, digits)}: ${t("countAppointments", { count: items.length })}`}
            >
              <span className="block text-xs font-semibold">{formatDigits(isoToCal(d, kind).d, digits)}</span>
              {items.slice(0, 3).map((a) => (
                <span key={a.id} className={`mt-0.5 block truncate rounded px-1 text-[11px] ${STATUS_BLOCK[a.status]}`}>
                  <span dir="ltr">{timeLabel(a.startsAt, digits)}</span> {patientName(a.patient, locale)}
                </span>
              ))}
              {items.length > 3 ? <span className="mt-0.5 block text-[11px] text-muted">+{formatDigits(items.length - 3, digits)}</span> : null}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Tabs label={t("view")} value={view} onChange={setView} tabs={(["day", "week", "month"] as const).map((v) => ({ key: v, label: t(`views.${v}`) }))} />
        <div className="min-w-48">
          <Label htmlFor="cal-doctor" className="sr-only">
            {t("doctor")}
          </Label>
          <DoctorSelect id="cal-doctor" value={doctorId} onChange={setDoctorId} allowAll />
        </div>
        <div className="flex items-center gap-1">
          <IconButton label={t("previous")} onClick={() => step(-1)}>
            <FaChevronLeft aria-hidden="true" className="rtl:-scale-x-100" />
          </IconButton>
          <Button size="sm" onClick={() => setDate(todayDate)}>
            {t("today")}
          </Button>
          <IconButton label={t("next")} onClick={() => step(1)}>
            <FaChevronRight aria-hidden="true" className="rtl:-scale-x-100" />
          </IconButton>
        </div>
        <h2 className="min-w-0 flex-1 text-lg font-semibold" aria-live="polite">
          {title}
        </h2>
        {canCreate ? (
          <Button variant="primary" icon={<FaPlus aria-hidden="true" />} onClick={() => setBooking({ doctorId: doctorId || undefined, date })}>
            {t("newAppointment")}
          </Button>
        ) : null}
      </div>

      {doctors.isPending || (list.isPending && !list.data) ? (
        <Skeleton className="h-96 w-full" />
      ) : doctors.isError || list.isError ? (
        <ErrorState error={doctors.error ?? list.error} onRetry={() => (doctors.isError ? doctors.refetch() : list.refetch())} />
      ) : view === "month" ? (
        monthGrid()
      ) : columns.length === 0 ? (
        <p className="py-10 text-center text-muted">{t("noDoctors")}</p>
      ) : (
        grid
      )}
      {view !== "month" && canMove ? <p className="mt-3 text-xs text-muted">{t("dragHint")}</p> : null}
      {view === "week" && !doctorId && shownDoctors.length > 1 ? <p className="mt-1 text-xs text-muted">{t("weekAllDoctorsHint")}</p> : null}

      <AppointmentDetailsDialog appointment={selected} onClose={() => setSelected(null)} />
      {booking ? <NewAppointmentDialog open onClose={() => setBooking(null)} initial={booking} /> : null}
    </Card>
  );
}
