"use client";

import { useLocale, useTranslations } from "next-intl";
import { use, useState } from "react";
import { FaDownload, FaPen, FaPlus, FaTrashCan, FaTriangleExclamation, FaUpload } from "react-icons/fa6";
import { ALLERGY_SEVERITY, DOCUMENT_KINDS, LOCALE_INFO, PERMISSIONS, formatDigits, type Locale, type PatientProfile } from "@arya-hms/shared";
import { Link, useRouter } from "@/i18n/navigation";
import { useMe } from "@/lib/api/auth";
import {
  documentUrl,
  useAddAllergy,
  useAddContact,
  useAppointments,
  useDeletePatient,
  usePatient,
  usePatientDocuments,
  usePatientVisits,
  useRemoveAllergy,
  useRemoveContact,
  useRemoveDocument,
  useUploadDocument,
} from "@/lib/api/clinic";
import { useRuntimeMessage } from "@/lib/use-message";
import { dateTimeLabel, dayLabel, digitsFor, doctorName, kabulDate, patientName } from "@/lib/format";
import { EditPatientDialog } from "@/components/admin/clinic/patient-dialogs";
import { MedicalHistory } from "@/components/admin/medical/medical-history";
import { PatientBilling } from "@/components/admin/billing/patient-billing";
import { StatusBadge } from "@/components/admin/clinic/status-badge";
import { useFieldErrors } from "@/components/admin/clinic/use-field-errors";
import { Badge } from "@/components/admin/ui/badge";
import { Button, IconButton } from "@/components/admin/ui/button";
import { Card, CardHeader } from "@/components/admin/ui/card";
import { Dialog } from "@/components/admin/ui/dialog";
import { FieldError, Input, Label, Select, Switch } from "@/components/admin/ui/field";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/admin/ui/states";
import { Tabs } from "@/components/admin/ui/tabs";
import { useToast } from "@/components/admin/ui/toast";

type TabKey = "overview" | "visits" | "appointments" | "medical" | "billing" | "documents";

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 font-medium">{children || "—"}</dd>
    </div>
  );
}

function Overview({ p, canEdit }: { p: PatientProfile; canEdit: boolean }) {
  const t = useTranslations("patients");
  const locale = useLocale() as Locale;
  const me = useMe();
  const digits = digitsFor(me.data, locale);
  const toast = useToast();
  const message = useRuntimeMessage();
  const addContact = useAddContact(p.id);
  const removeContact = useRemoveContact(p.id);
  const addAllergy = useAddAllergy(p.id);
  const removeAllergy = useRemoveAllergy(p.id);
  const contactErrors = useFieldErrors();
  const allergyErrors = useFieldErrors();
  const [contact, setContact] = useState({ name: "", relation: "", phone: "", isEmergency: true });
  const [allergy, setAllergy] = useState({ allergen: "", reaction: "", severity: "" });

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader title={t("details")} />
        <dl className="grid gap-4 sm:grid-cols-3">
          <Detail label={t("fields.nameLatin")}>
            <span dir="ltr">{p.nameLatin}</span>
          </Detail>
          <Detail label={t("fields.nameLocal")}>{p.nameLocal}</Detail>
          <Detail label={t("fields.fatherName")}>{p.fatherName}</Detail>
          <Detail label={t("fields.department")}>{p.specialty ? p.specialty.name[locale]?.trim() || p.specialty.name.en : null}</Detail>
          <Detail label={t("fields.doctor")}>{p.doctor ? doctorName(p.doctor, locale) : null}</Detail>
          <Detail label={t("fields.dateOfBirth")}>{p.dateOfBirth ? dayLabel(p.dateOfBirth, locale, digits) : null}</Detail>
          <Detail label={t("fields.guardian")}>
            {p.guardianRelation ? `${t(`guardians.${p.guardianRelation}` as "guardians.son_of")} ` : ""}
            <span dir="ltr">{p.guardianNameLatin}</span>
          </Detail>
          <Detail label={t("fields.phone")}>
            <span dir="ltr">{p.phone}</span>
          </Detail>
          <Detail label={t("fields.nationalId")}>
            <span dir="ltr">{p.nationalId}</span>
          </Detail>
          <Detail label={t("fields.preferredLocale")}>{LOCALE_INFO[p.preferredLocale as Locale]?.nativeName}</Detail>
          <Detail label={t("fields.bloodGroup")}>
            <span dir="ltr">{p.bloodGroup}</span>
          </Detail>
          <Detail label={t("fields.address")}>{p.address}</Detail>
        </dl>
      </Card>

      <Card>
        <CardHeader title={t("allergies")} />
        {p.allergies.length === 0 ? (
          <p className="text-sm text-muted">{t("noAllergies")}</p>
        ) : (
          <ul className="space-y-2">
            {p.allergies.map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-2 rounded-xl bg-danger-surface px-3 py-2 text-sm text-danger">
                <span>
                  <b>{a.allergen}</b>
                  {a.severity ? ` · ${t(`severity.${a.severity}` as "severity.mild")}` : ""}
                  {a.reaction ? <span className="block text-xs opacity-80">{a.reaction}</span> : null}
                </span>
                {canEdit ? (
                  <IconButton label={`${t("remove")}: ${a.allergen}`} onClick={() => removeAllergy.mutate(a.id, { onError: (e) => toast("error", message(e)) })}>
                    <FaTrashCan aria-hidden="true" />
                  </IconButton>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {canEdit ? (
          <form
            className="mt-4 space-y-2 border-t border-border pt-4"
            onSubmit={async (e) => {
              e.preventDefault();
              allergyErrors.clear();
              try {
                await addAllergy.mutateAsync({ allergen: allergy.allergen, reaction: allergy.reaction, severity: (allergy.severity || null) as never });
                setAllergy({ allergen: "", reaction: "", severity: "" });
              } catch (err) {
                allergyErrors.take(err);
              }
            }}
          >
            <Label htmlFor="al-name">{t("addAllergy")}</Label>
            <Input id="al-name" placeholder={t("allergen")} value={allergy.allergen} onChange={(e) => setAllergy((a) => ({ ...a, allergen: e.target.value }))} />
            <FieldError>{allergyErrors.errors.allergen}</FieldError>
            <div className="grid gap-2">
              <Input aria-label={t("reaction")} placeholder={t("reaction")} value={allergy.reaction} onChange={(e) => setAllergy((a) => ({ ...a, reaction: e.target.value }))} />
              <Select aria-label={t("severityLabel")} value={allergy.severity} onChange={(e) => setAllergy((a) => ({ ...a, severity: e.target.value }))}>
                <option value="">{t("severityLabel")}</option>
                {ALLERGY_SEVERITY.map((s) => (
                  <option key={s} value={s}>
                    {t(`severity.${s}`)}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" size="sm" icon={<FaPlus aria-hidden="true" />} loading={addAllergy.isPending}>
              {t("add")}
            </Button>
          </form>
        ) : null}
      </Card>

      <Card className="lg:col-span-3">
        <CardHeader title={t("contacts")} />
        {p.contacts.length === 0 ? (
          <p className="text-sm text-muted">{t("noContacts")}</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {p.contacts.map((c) => (
              <li key={c.id} className="glass-subtle flex items-center justify-between gap-2 rounded-2xl px-4 py-3 text-sm">
                <span>
                  <b>{c.name}</b> {c.relation ? <span className="text-muted">· {c.relation}</span> : null}
                  {c.isEmergency ? <Badge tone="danger" className="ms-2">{t("emergency")}</Badge> : null}
                  <span className="block text-muted" dir="ltr">
                    {c.phone}
                  </span>
                </span>
                {canEdit ? (
                  <IconButton label={`${t("remove")}: ${c.name}`} onClick={() => removeContact.mutate(c.id, { onError: (e) => toast("error", message(e)) })}>
                    <FaTrashCan aria-hidden="true" />
                  </IconButton>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {canEdit ? (
          <form
            className="mt-4 grid gap-2 border-t border-border pt-4 sm:grid-cols-[1fr_1fr_1fr_auto_auto] sm:items-end"
            onSubmit={async (e) => {
              e.preventDefault();
              contactErrors.clear();
              try {
                await addContact.mutateAsync(contact);
                setContact({ name: "", relation: "", phone: "", isEmergency: true });
              } catch (err) {
                contactErrors.take(err);
              }
            }}
          >
            <div>
              <Label htmlFor="ct-name">{t("contactName")}</Label>
              <Input id="ct-name" value={contact.name} onChange={(e) => setContact((c) => ({ ...c, name: e.target.value }))} />
              <FieldError>{contactErrors.errors.name}</FieldError>
            </div>
            <div>
              <Label htmlFor="ct-rel">{t("relation")}</Label>
              <Input id="ct-rel" value={contact.relation} onChange={(e) => setContact((c) => ({ ...c, relation: e.target.value }))} />
            </div>
            <div>
              <Label htmlFor="ct-phone">{t("fields.phone")}</Label>
              <Input id="ct-phone" type="tel" dir="ltr" value={contact.phone} onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))} />
              <FieldError>{contactErrors.errors.phone}</FieldError>
            </div>
            <label className="flex h-11 items-center gap-2 text-sm">
              <Switch checked={contact.isEmergency} onChange={(v) => setContact((c) => ({ ...c, isEmergency: v }))} label={t("emergency")} />
              {t("emergency")}
            </label>
            <Button type="submit" icon={<FaPlus aria-hidden="true" />} loading={addContact.isPending}>
              {t("add")}
            </Button>
          </form>
        ) : null}
      </Card>
      <p className="text-xs text-muted lg:col-span-3">{t("updatedAt", { date: dateTimeLabel(p.updatedAt, locale, digits) })}</p>
    </div>
  );
}

function Visits({ id }: { id: string }) {
  const t = useTranslations("patients");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const visits = usePatientVisits(id);
  if (visits.isPending) return <LoadingBlock rows={3} />;
  if (visits.isError) return <ErrorState error={visits.error} onRetry={() => visits.refetch()} />;
  if (!visits.data.length) return <EmptyState title={t("noVisits")} text={t("noVisitsText")} />;
  return (
    <Card>
      <ul className="divide-y divide-border">
        {visits.data.map((v) => (
          <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <span>
              <b dir="ltr" className="font-mono">
                {v.visitNo}
              </b>{" "}
              · {dateTimeLabel(v.registeredAt, locale, digits)}
            </span>
            <span className="text-muted" dir="ltr">
              {v.consultant}
            </span>
            <Badge tone={v.status === "open" ? "info" : "neutral"}>{t(`visitStatus.${v.status}` as "visitStatus.open")}</Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function PatientAppointments({ id }: { id: string }) {
  const t = useTranslations("patients");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const [range] = useState(() => ({ from: new Date(Date.now() - 80 * 86_400_000).toISOString(), to: new Date(Date.now() + 12 * 86_400_000).toISOString() }));
  const list = useAppointments({ ...range, patientId: id });
  if (list.isPending) return <LoadingBlock rows={3} />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => list.refetch()} />;
  if (!list.data.length) return <EmptyState title={t("noAppointments")} />;
  return (
    <Card>
      <ul className="divide-y divide-border">
        {[...list.data].reverse().map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <span>{dateTimeLabel(a.startsAt, locale, digits)}</span>
            <span className="text-muted" dir="ltr">
              {a.doctor.nameLatin}
            </span>
            <StatusBadge status={a.status} />
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">{t("appointmentsWindow")}</p>
    </Card>
  );
}

function Documents({ id, canEdit }: { id: string; canEdit: boolean }) {
  const t = useTranslations("patients");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const toast = useToast();
  const message = useRuntimeMessage();
  const docs = usePatientDocuments(id);
  const upload = useUploadDocument(id);
  const remove = useRemoveDocument(id);
  const fe = useFieldErrors();
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<string>("imaging");
  const [title, setTitle] = useState("");

  const open = async (docId: string) => {
    try {
      const { url } = await documentUrl(id, docId);
      window.open(url, "_blank", "noopener");
    } catch (err) {
      toast("error", message(err));
    }
  };

  return (
    <div className="space-y-5">
      {canEdit ? (
        <Card>
          <CardHeader title={t("uploadDocument")} description={t("uploadDocumentHelp")} />
          <form
            className="grid gap-3 sm:grid-cols-[1fr_auto_1fr_auto] sm:items-end"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!file) return;
              fe.clear();
              try {
                await upload.mutateAsync({ file, kind, title });
                toast("success", t("uploaded"));
                setFile(null);
                setTitle("");
                (e.target as HTMLFormElement).reset();
              } catch (err) {
                fe.take(err);
              }
            }}
          >
            <div>
              <Label htmlFor="doc-file">{t("file")}</Label>
              <Input id="doc-file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              <FieldError>{fe.errors.file}</FieldError>
            </div>
            <div>
              <Label htmlFor="doc-kind">{t("documentKind")}</Label>
              <Select id="doc-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
                {DOCUMENT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`documentKinds.${k}`)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="doc-title">{t("documentTitle")}</Label>
              <Input id="doc-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <Button type="submit" variant="primary" icon={<FaUpload aria-hidden="true" />} loading={upload.isPending} disabled={!file}>
              {t("upload")}
            </Button>
          </form>
          {fe.formError ? <p className="mt-2 text-sm text-danger">{fe.formError}</p> : null}
        </Card>
      ) : null}
      <Card>
        {docs.isPending ? (
          <LoadingBlock rows={3} />
        ) : docs.isError ? (
          <ErrorState error={docs.error} onRetry={() => docs.refetch()} />
        ) : !docs.data.length ? (
          <EmptyState title={t("noDocuments")} />
        ) : (
          <ul className="divide-y divide-border">
            {docs.data.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <b>{d.title || t(`documentKinds.${d.kind}` as "documentKinds.other")}</b>
                  <span className="block text-xs text-muted">
                    {t(`documentKinds.${d.kind}` as "documentKinds.other")} · {dayLabel(kabulDate(d.createdAt), locale, digits)} ·{" "}
                    <span dir="ltr">{formatDigits(Math.max(1, Math.round(d.sizeBytes / 1024)), digits)} KB</span>
                  </span>
                </span>
                <Button size="sm" icon={<FaDownload aria-hidden="true" />} onClick={() => open(d.id)}>
                  {t("open")}
                </Button>
                {canEdit ? (
                  <IconButton label={`${t("remove")}: ${d.title ?? d.kind}`} onClick={() => remove.mutate(d.id, { onError: (e) => toast("error", message(e)) })}>
                    <FaTrashCan aria-hidden="true" />
                  </IconButton>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted">{t("documentsPrivacy")}</p>
      </Card>
    </div>
  );
}

export default function PatientProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations("patients");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const me = useMe();
  const digits = digitsFor(me.data, locale);
  const perms = me.data?.permissions ?? [];
  const canEdit = perms.includes(PERMISSIONS.PATIENTS_UPDATE);
  const canDelete = perms.includes(PERMISSIONS.PATIENTS_DELETE);
  const canSeeAppointments = perms.includes(PERMISSIONS.APPOINTMENTS_READ) || perms.includes(PERMISSIONS.APPOINTMENTS_READ_OWN);
  const patient = usePatient(id);
  const remove = useDeletePatient(id);
  const toast = useToast();
  const message = useRuntimeMessage();
  const [tab, setTab] = useState<TabKey>("overview");
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (patient.isPending) return <LoadingBlock rows={6} />;
  if (patient.isError) return <ErrorState error={patient.error} onRetry={() => patient.refetch()} />;
  const p = patient.data;

  const tabs: { key: TabKey; label: string }[] = [
    { key: "overview", label: t("tabs.overview") },
    { key: "visits", label: `${t("tabs.visits")} (${formatDigits(p.counts.visits, digits)})` },
    ...(canSeeAppointments ? [{ key: "appointments" as const, label: t("tabs.appointments") }] : []),
    ...(perms.includes(PERMISSIONS.MEDICAL_READ) ? [{ key: "medical" as const, label: t("tabs.medical") }] : []),
    ...(perms.includes(PERMISSIONS.PAYMENTS_READ) ? [{ key: "billing" as const, label: t("tabs.billing") }] : []),
    { key: "documents", label: `${t("tabs.documents")} (${formatDigits(p.counts.documents, digits)})` },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <nav aria-label={t("breadcrumb")} className="mb-3 text-sm text-muted">
        <Link href="/admin/patients" className="hover:text-foreground">
          {t("title")}
        </Link>{" "}
        / <span dir="ltr">{p.patientCode}</span>
      </nav>
      <Card className="mb-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold">
              {p.title ? `${t(`titles.${p.title}` as "titles.mr")} ` : ""}
              {patientName(p, locale)}
            </h1>
            <p className="mt-1 text-sm text-muted">
              <span dir="ltr" className="font-mono">
                {p.patientCode}
              </span>{" "}
              · {p.ageYears !== null ? `${p.ageIsEstimated ? "~" : ""}${formatDigits(p.ageYears, digits)} ${t("years")}` : "—"} · {t(`sexes.${p.sex}` as "sexes.male")}
              {p.phone ? (
                <>
                  {" · "}
                  <span dir="ltr">{p.phone}</span>
                </>
              ) : null}
            </p>
            {p.allergies.length ? (
              <p className="mt-2 inline-flex items-center gap-2 rounded-full bg-danger-surface px-3 py-1 text-sm font-medium text-danger">
                <FaTriangleExclamation aria-hidden="true" /> {t("allergyAlert", { list: p.allergies.map((a) => a.allergen).join("، ") })}
              </p>
            ) : null}
          </div>
          <div className="flex gap-2">
            {canEdit ? (
              <Button icon={<FaPen aria-hidden="true" />} onClick={() => setEditing(true)}>
                {t("edit")}
              </Button>
            ) : null}
            {canDelete ? (
              <Button variant="danger" icon={<FaTrashCan aria-hidden="true" />} onClick={() => setDeleting(true)}>
                {t("delete")}
              </Button>
            ) : null}
          </div>
        </div>
      </Card>

      <div className="mb-5">
        <Tabs label={t("tabsLabel")} value={tab} onChange={setTab} tabs={tabs} />
      </div>

      {tab === "overview" ? <Overview p={p} canEdit={canEdit} /> : null}
      {tab === "visits" ? <Visits id={id} /> : null}
      {tab === "appointments" ? <PatientAppointments id={id} /> : null}
      {tab === "medical" ? <MedicalHistory patientId={id} /> : null}
      {tab === "billing" ? <PatientBilling patient={p} /> : null}
      {tab === "documents" ? <Documents id={id} canEdit={canEdit} /> : null}

      <EditPatientDialog patient={p} open={editing} onClose={() => setEditing(false)} />
      <Dialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title={t("deleteTitle")}
        description={t("deleteHelp")}
        footer={
          <>
            <Button onClick={() => setDeleting(false)}>{t("cancel")}</Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() =>
                remove.mutate(undefined, {
                  onSuccess: () => {
                    toast("success", t("deleted"));
                    router.replace("/admin/patients");
                  },
                  onError: (e) => toast("error", message(e)),
                })
              }
            >
              {t("delete")}
            </Button>
          </>
        }
      >
        <p className="text-sm">
          <b>{patientName(p, locale)}</b> · <span dir="ltr">{p.patientCode}</span>
        </p>
      </Dialog>
    </div>
  );
}
