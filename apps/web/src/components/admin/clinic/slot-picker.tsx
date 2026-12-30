"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect } from "react";
import type { Locale } from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { useSlots } from "@/lib/api/clinic";
import { digitsFor, timeLabel } from "@/lib/format";
import { CalendarPicker } from "@/components/site/calendar-picker";
import { Label } from "../ui/field";
import { Skeleton } from "../ui/states";

/** Pick a day (Solar Hijri in fa/ps) and one of the doctor's free slots on it. */
export function SlotPicker({
  doctorId,
  date,
  onDate,
  value,
  onChange,
  idPrefix,
  serviceId,
  preferredTime,
}: {
  doctorId: string | null;
  /** The service decides how long the visit is, so only slots long enough are offered. */
  serviceId?: string | null;
  /** "HH:MM" (Kabul) the patient asked for: selected automatically when that slot is free. */
  preferredTime?: string | null;
  date: string;
  onDate: (d: string) => void;
  value: string | null;
  onChange: (startsAt: string) => void;
  idPrefix: string;
}) {
  const t = useTranslations("appointments");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const slots = useSlots(doctorId, date || null, serviceId);
  const free = slots.data?.filter((s) => s.available) ?? [];
  const wanted = preferredTime ? free.find((s) => timeLabel(s.startsAt, "latin") === preferredTime) : undefined;

  useEffect(() => {
    if (!value && wanted) onChange(wanted.startsAt);
  }, [value, wanted, onChange]);

  return (
    <div className="grid gap-4 sm:grid-cols-[minmax(0,16rem)_1fr]">
      <div>
        <span id={`${idPrefix}-date-label`} className="mb-1.5 block text-sm font-medium">
          {t("date")}
        </span>
        <CalendarPicker id={`${idPrefix}-date`} value={date} onChange={onDate} describedBy={`${idPrefix}-date-label`} maxDaysAhead={365} />
      </div>
      <div>
        <Label>{t("time")}</Label>
        {!doctorId || !date ? (
          <p className="text-sm text-muted">{t("chooseDoctorAndDay")}</p>
        ) : slots.isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : free.length === 0 ? (
          <p className="text-sm text-muted">{t("noFreeSlots")}</p>
        ) : (
          <div role="radiogroup" aria-label={t("time")} className="flex flex-wrap gap-2">
            {free.map((s) => {
              const selected = value === s.startsAt;
              return (
                <button
                  key={s.startsAt}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onChange(s.startsAt)}
                  className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${selected ? "bg-primary text-primary-foreground shadow" : "glass-subtle hover:bg-foreground/10"}`}
                  dir="ltr"
                >
                  {timeLabel(s.startsAt, digits)}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
