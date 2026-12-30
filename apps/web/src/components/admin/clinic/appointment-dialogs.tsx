"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { FaCalendarCheck, FaCheck, FaDoorOpen, FaUserXmark, FaXmark } from "react-icons/fa6";
import { PERMISSIONS, STATUS_TRANSITIONS, formatDigits, type AppointmentView, type Locale, type PatientSummary } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import { useMe } from "@/lib/api/auth";
import { useChangeStatus, useCreateAppointment, useDoctors, useReschedule } from "@/lib/api/clinic";
import { useAllServices } from "@/lib/api/doctors";
import { useRuntimeMessage } from "@/lib/use-message";
import { dateTimeLabel, digitsFor, doctorName, kabulDate, patientName, serviceName, timeLabel } from "@/lib/format";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { FieldError, Input, Label, Select, Textarea } from "../ui/field";
import { useToast } from "../ui/toast";
import { PatientPicker } from "./patient-picker";
import { SlotPicker } from "./slot-picker";
import { StatusBadge } from "./status-badge";
import { useFieldErrors } from "./use-field-errors";

export function DoctorSelect({ id, value, onChange, allowAll }: { id: string; value: string; onChange: (v: string) => void; allowAll?: boolean }) {
  const t = useTranslations("appointments");
  const locale = useLocale() as Locale;
  const doctors = useDoctors();
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      {allowAll ? <option value="">{t("allDoctors")}</option> : <option value="">{t("chooseDoctor")}</option>}
      {(doctors.data ?? []).map((d) => (
        <option key={d.id} value={d.id}>
          {doctorName(d, locale)}
        </option>
      ))}
    </Select>
  );
}

/** Services the chosen doctor provides (a service with no doctors listed is offered by everyone). */
export function ServiceSelect({ id, doctorId, value, onChange }: { id: string; doctorId: string; value: string; onChange: (v: string) => void }) {
  const t = useTranslations("appointments");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const services = useAllServices();
  const list = (services.data ?? []).filter((s) => !doctorId || s.doctors.length === 0 || s.doctors.some((d) => d.id === doctorId));
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t("noService")}</option>
      {list.map((s) => (
        <option key={s.id} value={s.id}>
          {serviceName(s, locale)}
          {s.durationMinutes ? ` · ${t("minutesShort", { n: formatDigits(String(s.durationMinutes), digits) })}` : ""}
        </option>
      ))}
    </Select>
  );
}

/** Book an appointment: patient, doctor, a free slot, reason. Prefilled when opened from a calendar slot. */
export function NewAppointmentDialog({
  open,
  onClose,
  initial,
}: {
  open: boolean;
  onClose: () => void;
  initial?: { doctorId?: string; date?: string; startsAt?: string; patient?: PatientSummary };
}) {
  const t = useTranslations("appointments");
  const toast = useToast();
  const create = useCreateAppointment();
  const fe = useFieldErrors();
  const [patient, setPatient] = useState<PatientSummary | null>(initial?.patient ?? null);
  const [doctorId, setDoctorId] = useState(initial?.doctorId ?? "");
  const [serviceId, setServiceId] = useState("");
  const [date, setDate] = useState(initial?.date ?? (initial?.startsAt ? kabulDate(initial.startsAt) : ""));
  const [startsAt, setStartsAt] = useState<string | null>(initial?.startsAt ?? null);
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [source, setSource] = useState<"reception" | "phone" | "walk_in">("reception");

  const submit = async () => {
    fe.clear();
    try {
      await create.mutateAsync({ patientId: patient?.id ?? "", doctorId, serviceId: serviceId || undefined, startsAt: startsAt ?? "", reason: reason || undefined, notes: notes || undefined, source });
      toast("success", t("booked"));
      onClose();
    } catch (err) {
      fe.take(err);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={t("newAppointment")}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button variant="primary" onClick={submit} loading={create.isPending} disabled={!patient || !doctorId || !startsAt}>
            {t("book")}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <PatientPicker
          value={patient}
          onChange={(p) => {
            setPatient(p);
            // The patient's own doctor is suggested when no doctor is chosen yet.
            if (p?.doctorId && !doctorId) setDoctorId(p.doctorId);
          }}
          error={fe.errors.patientId}
        />
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="na-doctor" required>
              {t("doctor")}
            </Label>
            <DoctorSelect
              id="na-doctor"
              value={doctorId}
              onChange={(v) => {
                setDoctorId(v);
                setServiceId("");
                setStartsAt(null);
              }}
            />
          </div>
          <div>
            <Label htmlFor="na-service">{t("service")}</Label>
            <ServiceSelect
              id="na-service"
              doctorId={doctorId}
              value={serviceId}
              onChange={(v) => {
                setServiceId(v);
                setStartsAt(null);
              }}
            />
            <FieldError>{fe.errors.serviceId}</FieldError>
          </div>
          <div>
            <Label htmlFor="na-source">{t("source")}</Label>
            <Select id="na-source" value={source} onChange={(e) => setSource(e.target.value as typeof source)}>
              {(["reception", "phone", "walk_in"] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`sources.${s}`)}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <SlotPicker
          idPrefix="na"
          doctorId={doctorId || null}
          serviceId={serviceId || null}
          date={date}
          onDate={(d) => {
            setDate(d);
            setStartsAt(null);
          }}
          value={startsAt}
          onChange={setStartsAt}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="na-reason">{t("reason")}</Label>
            <Input id="na-reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="na-notes">{t("notes")}</Label>
            <Input id="na-notes" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        {fe.formError ? (
          <p role="alert" className="rounded-xl bg-danger-surface px-4 py-3 text-sm text-danger">
            {fe.formError}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

const ACTION_ICON = { confirmed: FaCheck, checked_in: FaDoorOpen, completed: FaCalendarCheck, cancelled: FaXmark, no_show: FaUserXmark } as const;

/** Details of one appointment with its next steps (confirm, check in, complete, cancel, no-show) and rescheduling. */
export function AppointmentDetailsDialog({ appointment, onClose }: { appointment: AppointmentView | null; onClose: () => void }) {
  return appointment ? <DetailsBody key={appointment.id + appointment.status + appointment.startsAt} a={appointment} onClose={onClose} /> : null;
}

function DetailsBody({ a, onClose }: { a: AppointmentView; onClose: () => void }) {
  const t = useTranslations("appointments");
  const locale = useLocale() as Locale;
  const me = useMe();
  const digits = digitsFor(me.data, locale);
  const message = useRuntimeMessage();
  const toast = useToast();
  const changeStatus = useChangeStatus();
  const reschedule = useReschedule();
  const perms = me.data?.permissions ?? [];
  const canUpdate = perms.includes(PERMISSIONS.APPOINTMENTS_UPDATE) || perms.includes(PERMISSIONS.APPOINTMENTS_UPDATE_OWN);
  const canOpenVisit = perms.includes(PERMISSIONS.MEDICAL_READ);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [moving, setMoving] = useState(false);
  const [date, setDate] = useState(kabulDate(a.startsAt));
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const next = STATUS_TRANSITIONS[a.status];

  const act = async (status: (typeof next)[number]) => {
    if (status === "cancelled" && !cancelling) return setCancelling(true);
    try {
      const updated = await changeStatus.mutateAsync({ id: a.id, body: { status: status as never, reason: status === "cancelled" ? cancelReason : undefined } });
      toast("success", t(`done.${status}` as "done.confirmed", { visitNo: updated.visitNo ?? "" }));
      onClose();
    } catch (err) {
      toast("error", message(err));
    }
  };

  const move = async () => {
    if (!startsAt) return;
    try {
      await reschedule.mutateAsync({ id: a.id, body: { startsAt } });
      toast("success", t("rescheduled"));
      onClose();
    } catch (err) {
      toast("error", message(err));
    }
  };

  return (
    <Dialog open onClose={onClose} size="lg" title={patientName(a.patient, locale)} description={`${dateTimeLabel(a.startsAt, locale, digits)} – ${timeLabel(a.endsAt, digits)}`}>
      <div className="space-y-5">
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted">{t("status.label")}</dt>
            <dd className="mt-1">
              <StatusBadge status={a.status} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t("doctor")}</dt>
            <dd className="mt-1 font-medium">{doctorName(a.doctor, locale)}</dd>
            {a.service ? <dd className="mt-0.5 text-xs text-muted">{serviceName(a.service, locale)}</dd> : null}
          </div>
          <div>
            <dt className="text-xs text-muted">{t("patient")}</dt>
            <dd className="mt-1">
              <Link href={`/admin/patients/${a.patient.id}`} className="font-medium text-primary hover:underline">
                <span dir="ltr">{a.patient.patientCode}</span>
              </Link>
              {a.patient.phone ? (
                <span className="ms-2 text-muted" dir="ltr">
                  {a.patient.phone}
                </span>
              ) : null}
            </dd>
          </div>
          {a.visitNo ? (
            <div>
              <dt className="text-xs text-muted">{t("visitNo")}</dt>
              <dd className="mt-1">
                {a.visitId && canOpenVisit ? (
                  <Link href={`/admin/visits/${a.visitId}`} className="font-mono text-primary hover:underline" dir="ltr">
                    {a.visitNo}
                  </Link>
                ) : (
                  <span className="font-mono" dir="ltr">
                    {a.visitNo}
                  </span>
                )}
              </dd>
            </div>
          ) : null}
          <div>
            <dt className="text-xs text-muted">{t("source")}</dt>
            <dd className="mt-1">
              {t(`sources.${a.source}` as "sources.reception")}
              {a.requestNo ? (
                <span className="ms-1 font-mono text-xs text-muted" dir="ltr">
                  {a.requestNo}
                </span>
              ) : null}
            </dd>
          </div>
          {a.reason ? (
            <div className="sm:col-span-3">
              <dt className="text-xs text-muted">{t("reason")}</dt>
              <dd className="mt-1">{a.reason}</dd>
            </div>
          ) : null}
          {a.cancelledReason ? (
            <div className="sm:col-span-3">
              <dt className="text-xs text-muted">{t("cancelReason")}</dt>
              <dd className="mt-1">{a.cancelledReason}</dd>
            </div>
          ) : null}
        </dl>

        {canUpdate && next.length ? (
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            {next.map((s) => {
              const Icon = ACTION_ICON[s as keyof typeof ACTION_ICON];
              return (
                <Button
                  key={s}
                  size="sm"
                  variant={s === "cancelled" || s === "no_show" ? "danger" : s === "checked_in" || s === "completed" ? "primary" : "secondary"}
                  icon={Icon ? <Icon aria-hidden="true" /> : undefined}
                  loading={changeStatus.isPending && changeStatus.variables?.body.status === s}
                  onClick={() => act(s)}
                >
                  {t(`actions.${s}` as "actions.confirmed")}
                </Button>
              );
            })}
            {a.status === "scheduled" || a.status === "confirmed" ? (
              <Button size="sm" onClick={() => setMoving((m) => !m)} aria-expanded={moving}>
                {t("reschedule")}
              </Button>
            ) : null}
          </div>
        ) : null}

        {cancelling ? (
          <div className="glass-subtle space-y-2 rounded-2xl p-4">
            <Label htmlFor="cancel-reason" required>
              {t("cancelReason")}
            </Label>
            <Textarea id="cancel-reason" rows={2} value={cancelReason} maxLength={300} onChange={(e) => setCancelReason(e.target.value)} />
            <FieldError>{changeStatus.error && !cancelReason ? message("validation.reason_required") : null}</FieldError>
            <div className="flex gap-2">
              <Button size="sm" variant="danger" disabled={!cancelReason.trim()} loading={changeStatus.isPending} onClick={() => act("cancelled")}>
                {t("confirmCancel")}
              </Button>
              <Button size="sm" onClick={() => setCancelling(false)}>
                {t("back")}
              </Button>
            </div>
          </div>
        ) : null}

        {moving ? (
          <div className="glass-subtle space-y-3 rounded-2xl p-4">
            <SlotPicker idPrefix="mv" doctorId={a.doctor.id} date={date} onDate={(d) => { setDate(d); setStartsAt(null); }} value={startsAt} onChange={setStartsAt} />
            <Button size="sm" variant="primary" disabled={!startsAt} loading={reschedule.isPending} onClick={move}>
              {t("moveHere")}
            </Button>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
