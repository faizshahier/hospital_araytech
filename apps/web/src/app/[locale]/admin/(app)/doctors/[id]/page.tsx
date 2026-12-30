"use client";

import { useLocale, useTranslations } from "next-intl";
import { use, useState } from "react";
import { FaArrowLeft, FaArrowUpRightFromSquare, FaPen, FaPhone, FaTrashCan } from "react-icons/fa6";
import { PERMISSIONS, formatDigits, type DoctorDetail, type Locale } from "@arya-hms/shared";
import { Link, useRouter } from "@/i18n/navigation";
import { useMe } from "@/lib/api/auth";
import { useAppointments } from "@/lib/api/clinic";
import { useDeleteDoctor, useDoctor } from "@/lib/api/doctors";
import { dateTimeLabel, digitsFor, doctorName, localText, patientName, serviceName } from "@/lib/format";
import { useRuntimeMessage } from "@/lib/use-message";
import { Money } from "@/components/admin/billing/money";
import { TimeOff, WeeklyHours } from "@/components/admin/clinic/schedule-editor";
import { StatusBadge } from "@/components/admin/clinic/status-badge";
import { AvailabilityBadge, DoctorAvatar, useHoursLabel } from "@/components/admin/doctors/doctor-bits";
import { DoctorFormDialog } from "@/components/admin/doctors/doctor-form";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card, CardHeader } from "@/components/admin/ui/card";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/admin/ui/states";
import { Tabs } from "@/components/admin/ui/tabs";
import { useToast } from "@/components/admin/ui/toast";

type Tab = "overview" | "services" | "schedule" | "appointments";

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  );
}

function Overview({ d }: { d: DoctorDetail }) {
  const t = useTranslations("doctors");
  const tc = useTranslations("calendar");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const hours = useHoursLabel();
  const weekdays = tc.raw("weekdays") as string[];
  const days = [6, 0, 1, 2, 3, 4, 5]
    .map((wd) => ({ wd, blocks: d.schedule.filter((b) => b.isActive && b.weekday === wd) }))
    .filter((x) => x.blocks.length);
  const qualifications = localText(d.qualifications, locale);
  const bio = localText(d.bio, locale);
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-5">
        <Card>
          <CardHeader title={t("qualifications")} />
          {qualifications ? <p className="whitespace-pre-line text-sm leading-relaxed">{qualifications}</p> : <p className="text-sm text-muted">{t("notSet")}</p>}
          {d.experienceYears !== null ? <p className="mt-3 text-sm text-muted">{t("yearsExperience", { count: d.experienceYears, n: formatDigits(String(d.experienceYears), digits) })}</p> : null}
        </Card>
        <Card>
          <CardHeader title={t("bio")} />
          {bio ? <p className="whitespace-pre-line text-sm leading-relaxed">{bio}</p> : <p className="text-sm text-muted">{t("notSet")}</p>}
        </Card>
      </div>
      <div className="space-y-5">
        <Card>
          <CardHeader title={t("workingDays")} />
          {days.length ? (
            <ul className="space-y-1.5 text-sm">
              {days.map((x) => (
                <li key={x.wd} className="flex justify-between gap-3">
                  <span className="font-medium">{weekdays[x.wd]}</span>
                  <span className="text-muted" dir="ltr">
                    {hours(x.blocks)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{t("noSchedule")}</p>
          )}
        </Card>
        <Card>
          <CardHeader title={t("sections.contact")} />
          <dl className="space-y-3">
            <Info label={t("phone")}>
              {d.phone ? (
                <a href={`tel:${d.phone}`} dir="ltr" className="inline-flex items-center gap-1.5 hover:text-primary">
                  <FaPhone aria-hidden="true" /> {d.phone}
                </a>
              ) : (
                "—"
              )}
            </Info>
            <Info label={t("address")}>{d.address || "—"}</Info>
            <Info label={t("account")}>{d.user ? `${d.user.fullName} (${d.user.email})` : t("noAccount")}</Info>
          </dl>
        </Card>
        <Card>
          <CardHeader title={t("sections.website")} />
          <div className="flex flex-wrap gap-2">
            <Badge tone={d.showOnWebsite ? "success" : "neutral"}>{d.showOnWebsite ? t("onWebsite") : t("notOnWebsite")}</Badge>
            <Badge tone={d.onlineBooking ? "success" : "neutral"}>{d.onlineBooking ? t("bookingOn") : t("bookingOff")}</Badge>
          </div>
          {d.showOnWebsite && d.isActive && d.slug ? (
            <a href={`/${locale}/doctors/${d.slug}`} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
              {t("viewOnWebsite")} <FaArrowUpRightFromSquare aria-hidden="true" className="text-xs" />
            </a>
          ) : null}
        </Card>
      </div>
    </div>
  );
}

function Services({ d }: { d: DoctorDetail }) {
  const t = useTranslations("doctors");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  if (!d.services.length) return <EmptyState title={t("noServices")} text={t("noServicesText")} />;
  return (
    <Card>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-sm">
          <caption className="sr-only">{t("sections.services")}</caption>
          <thead>
            <tr className="border-b border-border text-muted">
              <th scope="col" className="py-2.5 text-start font-medium">{t("service")}</th>
              <th scope="col" className="py-2.5 text-start font-medium">{t("category")}</th>
              <th scope="col" className="py-2.5 text-start font-medium">{t("duration")}</th>
              <th scope="col" className="py-2.5 text-end font-medium">{t("price")}</th>
            </tr>
          </thead>
          <tbody>
            {d.services.map((s) => (
              <tr key={s.serviceId} className={`border-b border-border/60 ${s.isActive ? "" : "text-muted"}`}>
                <td className="py-3">
                  <b>{serviceName(s, locale)}</b>
                  <span className="ms-2 font-mono text-xs text-muted" dir="ltr">
                    {s.code}
                  </span>
                </td>
                <td className="py-3">{s.category ?? "—"}</td>
                <td className="py-3">{s.durationMinutes ? t("minutes", { n: formatDigits(String(s.durationMinutes), digits) }) : t("slotLength")}</td>
                <td className="py-3 text-end">
                  <Money value={s.price ?? s.defaultPrice} strong />
                  {s.price ? <span className="block text-[11px] text-muted">{t("ownPriceShort")}</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Upcoming({ d }: { d: DoctorDetail }) {
  const t = useTranslations("doctors");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const [range] = useState(() => {
    const from = new Date();
    return { from: from.toISOString(), to: new Date(from.getTime() + 30 * 86_400_000).toISOString() };
  });
  const list = useAppointments({ ...range, doctorId: d.id });
  if (list.isPending) return <LoadingBlock rows={4} />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => list.refetch()} />;
  const items = list.data.filter((a) => a.status !== "cancelled" && a.status !== "no_show");
  if (!items.length) return <EmptyState title={t("noUpcoming")} />;
  return (
    <Card>
      <CardHeader title={t("next30Days")} actions={<Link href="/admin/appointments" className="text-sm font-medium text-primary hover:underline">{t("openCalendar")}</Link>} />
      <ul className="divide-y divide-border">
        {items.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
            <span>
              <b>{dateTimeLabel(a.startsAt, locale, digits)}</b>
              <span className="ms-2">{patientName(a.patient, locale)}</span>
              {a.service ? <span className="ms-2 text-xs text-muted">· {serviceName(a.service, locale)}</span> : null}
            </span>
            <StatusBadge status={a.status} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function DoctorProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations("doctors");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const toast = useToast();
  const message = useRuntimeMessage();
  const me = useMe();
  const perms = me.data?.permissions ?? [];
  const canManage = perms.includes(PERMISSIONS.DOCTORS_MANAGE);
  const canSchedule = canManage || perms.includes(PERMISSIONS.APPOINTMENTS_UPDATE);
  const doctor = useDoctor(id);
  const remove = useDeleteDoctor();
  const [tab, setTab] = useState<Tab>("overview");
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (doctor.isPending) return <LoadingBlock rows={6} />;
  if (doctor.isError) return <ErrorState error={doctor.error} onRetry={() => doctor.refetch()} />;
  const d = doctor.data;
  const hasHistory = d.history.appointments + d.history.visits + d.history.prescriptions > 0;

  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/admin/doctors" className="mb-4 inline-flex items-center gap-2 text-sm text-muted hover:text-foreground">
        <FaArrowLeft aria-hidden="true" className="rtl:rotate-180" /> {t("backToList")}
      </Link>
      <Card className="mb-5">
        <div className="flex flex-wrap items-start gap-5">
          <DoctorAvatar url={d.photoUrl} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold tracking-[-0.02em]">{doctorName(d, locale)}</h1>
            {locale !== "en" ? (
              <p className="text-sm text-muted" dir="ltr">
                {d.nameLatin}
              </p>
            ) : null}
            <p className="mt-1 text-sm">{localText(d.professionalTitle, locale)}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <AvailabilityBadge value={d.availability} />
              {d.specialties.map((s) => (
                <Badge key={s.id} tone="info">
                  {localText(s.name, locale)}
                </Badge>
              ))}
            </div>
          </div>
          {canManage ? (
            <div className="flex gap-2">
              <Button icon={<FaPen aria-hidden="true" />} onClick={() => setEditing(true)}>
                {t("edit")}
              </Button>
              <Button variant="danger" icon={<FaTrashCan aria-hidden="true" />} onClick={() => { setDeleteError(null); setDeleting(true); }}>
                {hasHistory ? t("archive") : t("delete")}
              </Button>
            </div>
          ) : null}
        </div>
      </Card>

      <div className="mb-5">
        <Tabs
          label={t("profile")}
          value={tab}
          onChange={setTab}
          tabs={[
            { key: "overview", label: t("tabs.overview") },
            { key: "services", label: t("tabs.services") },
            ...(canSchedule ? [{ key: "schedule" as const, label: t("tabs.schedule") }] : []),
            { key: "appointments", label: t("tabs.appointments") },
          ]}
        />
      </div>

      {tab === "overview" ? <Overview d={d} /> : null}
      {tab === "services" ? <Services d={d} /> : null}
      {tab === "schedule" && canSchedule ? (
        <div className="space-y-5">
          <WeeklyHours key={d.schedule.map((s) => s.id).join()} doctor={d} />
          <TimeOff doctor={d} />
        </div>
      ) : null}
      {tab === "appointments" ? <Upcoming d={d} /> : null}

      {editing ? <DoctorFormDialog doctor={d} onClose={() => setEditing(false)} /> : null}
      <ConfirmDialog
        open={deleting}
        title={hasHistory ? t("archiveTitle") : t("deleteTitle")}
        text={hasHistory ? t("archiveText", { name: doctorName(d, locale) }) : t("deleteText", { name: doctorName(d, locale) })}
        confirmLabel={hasHistory ? t("archive") : t("delete")}
        loading={remove.isPending}
        error={deleteError}
        onClose={() => setDeleting(false)}
        onConfirm={async () => {
          try {
            const res = await remove.mutateAsync(d.id);
            toast("success", res.mode === "archived" ? t("archived") : t("deleted"));
            router.push("/admin/doctors");
          } catch (err) {
            setDeleteError(message(err));
          }
        }}
      />
    </div>
  );
}
