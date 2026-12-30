"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { FaCheck, FaPhone, FaStethoscope, FaUserDoctor, FaXmark } from "react-icons/fa6";
import { PERMISSIONS, type Locale, type PatientSummary } from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { useConfirmRequest, useRejectRequest, useRequests, type RequestRow } from "@/lib/api/clinic";
import { dateTimeLabel, dayLabel, digitsFor, doctorName, kabulDate, serviceName } from "@/lib/format";
import { formatDigits } from "@arya-hms/shared";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Dialog } from "../ui/dialog";
import { FieldError, Label, Textarea } from "../ui/field";
import { EmptyState, ErrorState, LoadingBlock } from "../ui/states";
import { Tabs } from "../ui/tabs";
import { useToast } from "../ui/toast";
import { DoctorSelect, ServiceSelect } from "./appointment-dialogs";
import { PatientForm, type PatientFormValues } from "./patient-form";
import { PatientPicker } from "./patient-picker";
import { SlotPicker } from "./slot-picker";
import { useFieldErrors } from "./use-field-errors";

const isLatin = (s: string) => /^[A-Za-z .'-]+$/.test(s.trim());

function ConfirmDialog({ req, onClose }: { req: RequestRow; onClose: () => void }) {
  const t = useTranslations("appointments");
  const toast = useToast();
  const confirm = useConfirmRequest();
  const fe = useFieldErrors();
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [patient, setPatient] = useState<PatientSummary | null>(null);
  const [newPatient, setNewPatient] = useState<PatientFormValues | null>(null);
  // The patient's own choices from the website are filled in; reception can still change them.
  const [doctorId, setDoctorId] = useState(req.doctor?.id ?? "");
  const [serviceId, setServiceId] = useState(req.service?.id ?? "");
  const today = kabulDate(new Date());
  const [date, setDate] = useState(req.preferredDate && req.preferredDate >= today ? req.preferredDate : today);
  const [startsAt, setStartsAt] = useState<string | null>(null);

  const submit = async () => {
    fe.clear();
    try {
      await confirm.mutateAsync({
        id: req.id,
        body: { doctorId, serviceId: serviceId || undefined, startsAt: startsAt ?? "", ...(mode === "existing" ? { patientId: patient?.id } : { newPatient: newPatient ?? ({} as PatientFormValues) }) },
      });
      toast("success", t("requestConfirmed"));
      onClose();
    } catch (err) {
      fe.take(err);
    }
  };

  const newErrors = Object.fromEntries(
    Object.entries(fe.errors)
      .filter(([k]) => k.startsWith("newPatient."))
      .map(([k, v]) => [k.slice("newPatient.".length), v]),
  );

  return (
    <Dialog
      open
      onClose={onClose}
      size="xl"
      title={t("confirmRequest")}
      description={`${req.fullName} · ${req.phone}`}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button variant="primary" onClick={submit} loading={confirm.isPending} disabled={!doctorId || !startsAt || (mode === "existing" && !patient)}>
            {t("confirmAndBook")}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <Tabs
          label={t("patient")}
          value={mode}
          onChange={setMode}
          tabs={[
            { key: "existing", label: t("existingPatient") },
            { key: "new", label: t("newPatient") },
          ]}
        />
        {mode === "existing" ? (
          <PatientPicker value={patient} onChange={setPatient} initialQuery={req.phone} error={fe.errors.patientId} />
        ) : (
          <PatientForm
            idPrefix="rq"
            initial={{ nameLatin: isLatin(req.fullName) ? req.fullName : "", nameLocal: isLatin(req.fullName) ? null : req.fullName, phone: req.phone, preferredLocale: req.locale }}
            errors={newErrors}
            onChange={setNewPatient}
          />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="rq-doctor" required>
              {t("doctor")}
            </Label>
            <DoctorSelect id="rq-doctor" value={doctorId} onChange={(v) => { setDoctorId(v); setStartsAt(null); }} />
          </div>
          <div>
            <Label htmlFor="rq-service">{t("service")}</Label>
            <ServiceSelect id="rq-service" doctorId={doctorId} value={serviceId} onChange={(v) => { setServiceId(v); setStartsAt(null); }} />
            <FieldError>{fe.errors.serviceId}</FieldError>
          </div>
        </div>
        <SlotPicker
          idPrefix="rq"
          serviceId={serviceId || null}
          preferredTime={doctorId === req.doctor?.id && date === req.preferredDate ? req.preferredTime : null}
          doctorId={doctorId || null}
          date={date} onDate={(d) => { setDate(d); setStartsAt(null); }} value={startsAt} onChange={setStartsAt} />
        {fe.formError ? (
          <p role="alert" className="rounded-xl bg-danger-surface px-4 py-3 text-sm text-danger">
            {fe.formError}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

function RejectDialog({ req, onClose }: { req: RequestRow; onClose: () => void }) {
  const t = useTranslations("appointments");
  const toast = useToast();
  const reject = useRejectRequest();
  const fe = useFieldErrors();
  const [reason, setReason] = useState("");
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("rejectRequest")}
      description={`${req.fullName} · ${req.requestNo}`}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button
            variant="danger"
            loading={reject.isPending}
            onClick={async () => {
              fe.clear();
              try {
                await reject.mutateAsync({ id: req.id, reason });
                toast("success", t("requestRejected"));
                onClose();
              } catch (err) {
                fe.take(err);
              }
            }}
          >
            {t("reject")}
          </Button>
        </>
      }
    >
      <Label htmlFor="rj-reason" required>
        {t("rejectReason")}
      </Label>
      <Textarea id="rj-reason" data-autofocus rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      <FieldError>{fe.errors.reason ?? fe.formError}</FieldError>
      <p className="mt-2 text-xs text-muted">{t("rejectHelp")}</p>
    </Dialog>
  );
}

export function RequestsInbox() {
  const t = useTranslations("appointments");
  const locale = useLocale() as Locale;
  const me = useMe();
  const digits = digitsFor(me.data, locale);
  const canAct = me.data?.permissions.includes(PERMISSIONS.APPOINTMENTS_CREATE);
  const [status, setStatus] = useState<"pending" | "confirmed" | "rejected">("pending");
  const list = useRequests(status);
  const [confirming, setConfirming] = useState<RequestRow | null>(null);
  const [rejecting, setRejecting] = useState<RequestRow | null>(null);

  return (
    <Card>
      <div className="mb-4">
        <Tabs label={t("requestStatus")} value={status} onChange={setStatus} tabs={(["pending", "confirmed", "rejected"] as const).map((s) => ({ key: s, label: t(`requestStatuses.${s}`) }))} />
      </div>
      {list.isPending ? (
        <LoadingBlock rows={3} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState title={t("noRequests")} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.data.map((r) => (
            <li key={r.id} className="glass-subtle rounded-2xl p-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">{r.fullName}</p>
                  <a href={`tel:${r.phone}`} className="inline-flex items-center gap-1 text-muted hover:text-primary" dir="ltr">
                    <FaPhone aria-hidden="true" /> {r.phone}
                  </a>
                </div>
                <span className="font-mono text-xs text-muted" dir="ltr">
                  {r.requestNo}
                </span>
              </div>
              <dl className="mt-3 space-y-1 text-muted">
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <div className="inline-flex items-center gap-1.5">
                    <dt>
                      <FaUserDoctor aria-hidden="true" />
                      <span className="sr-only">{t("doctor")}</span>
                    </dt>
                    <dd className="font-medium text-foreground">{r.doctor ? doctorName(r.doctor, locale) : t("anyDoctor")}</dd>
                  </div>
                  {r.service ? (
                    <div className="inline-flex items-center gap-1.5">
                      <dt>
                        <FaStethoscope aria-hidden="true" />
                        <span className="sr-only">{t("service")}</span>
                      </dt>
                      <dd className="text-foreground">{serviceName(r.service, locale)}</dd>
                    </div>
                  ) : null}
                </div>
                <div>
                  <dt className="inline">{t("preferred")}: </dt>
                  <dd className="inline">
                    {r.preferredDate ? dayLabel(r.preferredDate, locale, digits) : t("anyDay")}
                    {r.preferredTime ? ` · ${formatDigits(r.preferredTime, digits)}` : ""}
                  </dd>
                </div>
                {r.reason ? (
                  <div>
                    <dt className="inline">{t("reason")}: </dt>
                    <dd className="inline text-foreground">{r.reason}</dd>
                  </div>
                ) : null}
                {r.notes ? <dd className="text-foreground">{r.notes}</dd> : null}
                <div className="text-xs">{dateTimeLabel(r.createdAt, locale, digits)}</div>
              </dl>
              {r.status === "pending" && canAct ? (
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="primary" icon={<FaCheck aria-hidden="true" />} onClick={() => setConfirming(r)}>
                    {t("confirm")}
                  </Button>
                  <Button size="sm" variant="danger" icon={<FaXmark aria-hidden="true" />} onClick={() => setRejecting(r)}>
                    {t("reject")}
                  </Button>
                </div>
              ) : r.status === "confirmed" && r.appointment ? (
                <Badge tone="success" className="mt-3">
                  {t("bookedFor", { when: dateTimeLabel(r.appointment.startsAt, locale, digits) })}
                </Badge>
              ) : r.status === "rejected" ? (
                <Badge tone="danger" className="mt-3">
                  {r.rejectionReason}
                </Badge>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {confirming ? <ConfirmDialog req={confirming} onClose={() => setConfirming(null)} /> : null}
      {rejecting ? <RejectDialog req={rejecting} onClose={() => setRejecting(null)} /> : null}
    </Card>
  );
}
