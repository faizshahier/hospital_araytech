"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { FaPlus, FaTrashCan } from "react-icons/fa6";
import { type DoctorView, type Locale } from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { useAddTimeOff, useRemoveTimeOff, useSaveSchedule, useTimeOff } from "@/lib/api/clinic";
import { useRuntimeMessage } from "@/lib/use-message";
import { dateTimeLabel, digitsFor, kabulDate, kabulInstant } from "@/lib/format";
import { CalendarPicker } from "@/components/site/calendar-picker";
import { Button, IconButton } from "../ui/button";
import { Card, CardHeader } from "../ui/card";
import { FieldError, Input, Label, Select, Switch } from "../ui/field";
import { EmptyState, LoadingBlock } from "../ui/states";
import { useToast } from "../ui/toast";
import { useFieldErrors } from "./use-field-errors";

const WEEK = [6, 0, 1, 2, 3, 4, 5];
type Block = DoctorView["schedule"][number];

const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const toMinute = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

export function WeeklyHours({ doctor }: { doctor: DoctorView }) {
  const t = useTranslations("appointments");
  const tc = useTranslations("calendar");
  const toast = useToast();
  const message = useRuntimeMessage();
  const save = useSaveSchedule();
  const weekdays = tc.raw("weekdays") as string[];
  const [blocks, setBlocks] = useState<Omit<Block, "id">[]>(doctor.schedule.map((b) => ({ weekday: b.weekday, startMinute: b.startMinute, endMinute: b.endMinute, slotMinutes: b.slotMinutes, isActive: b.isActive })));
  const set = (i: number, patch: Partial<Block>) => setBlocks((bs) => bs.map((b, j) => (j === i ? { ...b, ...patch } : b)));

  return (
    <Card>
      <CardHeader title={t("weeklyHours")} description={t("weeklyHoursHelp")} />
      <div className="space-y-2">
        {blocks.map((b, i) => (
          <div key={i} className="glass-subtle grid items-end gap-2 rounded-2xl p-3 sm:grid-cols-[1fr_auto_auto_auto_auto_auto]">
            <div>
              <Label htmlFor={`b${i}-day`}>{t("day")}</Label>
              <Select id={`b${i}-day`} value={b.weekday} onChange={(e) => set(i, { weekday: Number(e.target.value) })}>
                {WEEK.map((wd) => (
                  <option key={wd} value={wd}>
                    {weekdays[wd]}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor={`b${i}-from`}>{t("from")}</Label>
              <Input id={`b${i}-from`} type="time" dir="ltr" step={300} value={toTime(b.startMinute)} onChange={(e) => set(i, { startMinute: toMinute(e.target.value) })} />
            </div>
            <div>
              <Label htmlFor={`b${i}-to`}>{t("to")}</Label>
              <Input id={`b${i}-to`} type="time" dir="ltr" step={300} value={toTime(b.endMinute)} onChange={(e) => set(i, { endMinute: toMinute(e.target.value) })} />
            </div>
            <div>
              <Label htmlFor={`b${i}-slot`}>{t("slotLength")}</Label>
              <Select id={`b${i}-slot`} value={b.slotMinutes} onChange={(e) => set(i, { slotMinutes: Number(e.target.value) })}>
                {[10, 15, 20, 30, 45, 60].map((m) => (
                  <option key={m} value={m}>
                    {t("minutes", { count: m })}
                  </option>
                ))}
              </Select>
            </div>
            <label className="flex h-11 items-center gap-2 text-sm">
              <Switch checked={b.isActive} onChange={(v) => set(i, { isActive: v })} label={t("active")} />
              {t("active")}
            </label>
            <IconButton label={t("removeBlock")} onClick={() => setBlocks((bs) => bs.filter((_, j) => j !== i))} className="mb-1">
              <FaTrashCan aria-hidden="true" />
            </IconButton>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap justify-between gap-2">
        <Button icon={<FaPlus aria-hidden="true" />} onClick={() => setBlocks((bs) => [...bs, { weekday: 6, startMinute: 540, endMinute: 780, slotMinutes: 20, isActive: true }])}>
          {t("addBlock")}
        </Button>
        <Button
          variant="primary"
          loading={save.isPending}
          onClick={async () => {
            try {
              await save.mutateAsync({ doctorId: doctor.id, body: { blocks } });
              toast("success", t("scheduleSaved"));
            } catch (err) {
              const d = (err as { details?: { message?: string }[] }).details?.[0]?.message;
              toast("error", message(d ?? err));
            }
          }}
        >
          {t("saveSchedule")}
        </Button>
      </div>
    </Card>
  );
}

export function TimeOff({ doctor }: { doctor: DoctorView }) {
  const t = useTranslations("appointments");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const toast = useToast();
  const list = useTimeOff(doctor.id);
  const add = useAddTimeOff();
  const remove = useRemoveTimeOff();
  const fe = useFieldErrors();
  const today = kabulDate(new Date());
  const [from, setFrom] = useState({ date: today, time: "08:00" });
  const [to, setTo] = useState({ date: today, time: "17:00" });
  const [reason, setReason] = useState("");

  return (
    <Card>
      <CardHeader title={t("timeOff")} description={t("timeOffHelp")} />
      <form
        className="grid items-end gap-3 lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto]"
        onSubmit={async (e) => {
          e.preventDefault();
          fe.clear();
          try {
            const res = await add.mutateAsync({
              doctorId: doctor.id,
              body: {
                startsAt: kabulInstant(from.date, toMinute(from.time)).toISOString(),
                endsAt: kabulInstant(to.date, toMinute(to.time)).toISOString(),
                reason: reason || undefined,
              },
            });
            toast("success", res.affectedAppointments ? t("timeOffAddedAffected", { count: res.affectedAppointments }) : t("timeOffAdded"));
            setReason("");
          } catch (err) {
            fe.take(err);
          }
        }}
      >
        <div>
          <span className="mb-1.5 block text-sm font-medium">{t("from")}</span>
          <CalendarPicker id="to-from-date" value={from.date} onChange={(d) => setFrom((f) => ({ ...f, date: d || today }))} maxDaysAhead={365} />
        </div>
        <Input aria-label={t("fromTime")} type="time" dir="ltr" value={from.time} onChange={(e) => setFrom((f) => ({ ...f, time: e.target.value }))} className="w-32" />
        <div>
          <span className="mb-1.5 block text-sm font-medium">{t("to")}</span>
          <CalendarPicker id="to-to-date" value={to.date} onChange={(d) => setTo((x) => ({ ...x, date: d || today }))} maxDaysAhead={365} />
        </div>
        <Input aria-label={t("toTime")} type="time" dir="ltr" value={to.time} onChange={(e) => setTo((x) => ({ ...x, time: e.target.value }))} className="w-32" />
        <div>
          <Label htmlFor="to-reason">{t("reason")}</Label>
          <Input id="to-reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <Button type="submit" icon={<FaPlus aria-hidden="true" />} loading={add.isPending}>
          {t("add")}
        </Button>
      </form>
      <FieldError>{fe.errors.endsAt ?? fe.formError}</FieldError>
      <div className="mt-4">
        {list.isPending ? (
          <LoadingBlock rows={2} />
        ) : !list.data?.length ? (
          <EmptyState title={t("noTimeOff")} />
        ) : (
          <ul className="divide-y divide-border">
            {list.data.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span>
                  {dateTimeLabel(x.startsAt, locale, digits)} → {dateTimeLabel(x.endsAt, locale, digits)}
                  {x.reason ? <span className="text-muted"> · {x.reason}</span> : null}
                </span>
                <IconButton label={t("removeTimeOff")} onClick={() => remove.mutate({ doctorId: doctor.id, id: x.id })}>
                  <FaTrashCan aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="mt-2 text-xs text-muted">{t("kabulTime")}</p>
    </Card>
  );
}
