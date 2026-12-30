"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { FaArrowUpRightFromSquare, FaPrint } from "react-icons/fa6";
import { PERMISSIONS, type Locale } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import { useMe } from "@/lib/api/auth";
import { useAddNote, useMedicalHistory } from "@/lib/api/medical";
import { dateTimeLabel, dayLabel, digitsFor } from "@/lib/format";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card, CardHeader } from "../ui/card";
import { FieldError, Label, Textarea } from "../ui/field";
import { EmptyState, ErrorState, LoadingBlock } from "../ui/states";
import { useToast } from "../ui/toast";
import { useFieldErrors } from "../clinic/use-field-errors";
import { PrescriptionLines } from "./prescription-lines";
import { RecordsCard } from "./record-editor";
import { RecordView } from "./record-view";
import { RevisionsButton } from "./revisions-dialog";
import { VitalsLine } from "./vitals";

function Notes({ patientId, notes, canCreate }: { patientId: string; notes: { id: string; body: string; createdAt: string; author: string | null }[]; canCreate: boolean }) {
  const t = useTranslations("medical");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const toast = useToast();
  const add = useAddNote(patientId);
  const fe = useFieldErrors();
  const [body, setBody] = useState("");
  return (
    <Card>
      <CardHeader title={t("notes")} description={t("notesHelp")} />
      {canCreate ? (
        <form
          className="mb-4"
          onSubmit={async (e) => {
            e.preventDefault();
            fe.clear();
            try {
              await add.mutateAsync(body);
              setBody("");
              toast("success", t("noteAdded"));
            } catch (err) {
              fe.take(err);
            }
          }}
        >
          <Label htmlFor="note-body" className="sr-only">
            {t("newNote")}
          </Label>
          <Textarea id="note-body" dir="auto" rows={2} maxLength={5000} placeholder={t("newNote")} value={body} onChange={(e) => setBody(e.target.value)} />
          <FieldError>{fe.errors.body ?? fe.formError}</FieldError>
          <div className="mt-2 flex justify-end">
            <Button type="submit" size="sm" loading={add.isPending} disabled={!body.trim()}>
              {t("addNote")}
            </Button>
          </div>
        </form>
      ) : null}
      {!notes.length ? (
        <p className="text-sm text-muted">{t("noNotes")}</p>
      ) : (
        <ul className="divide-y divide-border">
          {notes.map((n) => (
            <li key={n.id} className="py-2.5 text-sm">
              <p className="whitespace-pre-wrap" dir="auto">
                {n.body}
              </p>
              <p className="mt-1 text-xs text-muted">
                {dateTimeLabel(n.createdAt, locale, digits)}
                {n.author ? ` · ${n.author}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** The "Medical history" tab of the patient profile: visits newest first, each with vitals, records and prescriptions. */
export function MedicalHistory({ patientId }: { patientId: string }) {
  const t = useTranslations("medical");
  const tp = useTranslations("patients");
  const locale = useLocale() as Locale;
  const me = useMe();
  const digits = digitsFor(me.data, locale);
  const perms = me.data?.permissions ?? [];
  const canRead = perms.includes(PERMISSIONS.MEDICAL_READ);
  const canCreate = perms.includes(PERMISSIONS.MEDICAL_CREATE);
  const history = useMedicalHistory(patientId, canRead);

  if (!canRead) {
    return (
      <Card>
        <EmptyState title={t("noAccess")} text={t("noAccessText")} />
      </Card>
    );
  }
  if (history.isPending) return <LoadingBlock rows={5} />;
  if (history.isError) return <ErrorState error={history.error} onRetry={() => history.refetch()} />;
  const h = history.data;
  const loose = h.records.filter((r) => !r.visitId);

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <RevisionsButton patientId={patientId} unit={h.temperatureUnit} />
      </div>
      {!h.visits.length ? (
        <Card>
          <EmptyState title={tp("noVisits")} text={tp("noVisitsText")} />
        </Card>
      ) : (
        <ol className="space-y-4">
          {h.visits.map((v) => {
            const records = h.records.filter((r) => r.visitId === v.id);
            const prescriptions = h.prescriptions.filter((p) => p.visitId === v.id);
            return (
              <li key={v.id}>
                <Card>
                  <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">
                        <span dir="ltr" className="font-mono">
                          {v.visitNo}
                        </span>{" "}
                        · {dateTimeLabel(v.registeredAt, locale, digits)}
                      </h3>
                      <p className="text-sm text-muted">
                        <span dir="ltr">{v.consultant.nameLatin}</span>
                        {v.referringDoctorName ? (
                          <>
                            {" "}
                            · {t("referredBy")}: <span dir="ltr">{v.referringDoctorName}</span>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={v.status === "open" ? "info" : "neutral"}>{tp(`visitStatus.${v.status}`)}</Badge>
                      <Link
                        href={`/admin/visits/${v.id}`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium glass-subtle hover:bg-foreground/10"
                      >
                        <FaArrowUpRightFromSquare aria-hidden="true" className="rtl:-scale-x-100" /> {t("openVisit")}
                      </Link>
                    </div>
                  </div>
                  {v.vitals ? <VitalsLine v={v.vitals} unit={h.temperatureUnit} /> : null}
                  {records.map((r) => (
                    <div key={r.id} className="mt-3 border-t border-border pt-3">
                      <RecordView r={r} />
                    </div>
                  ))}
                  {prescriptions.map((p) => (
                    <div key={p.id} className="mt-3 border-t border-border pt-3">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm">
                          <span className="text-muted">{t("provisionalDiagnosis")}:</span> <span dir="auto">{p.provisionalDiagnosis || "—"}</span>
                        </p>
                        <Link
                          href={`/admin/print/prescription/${p.id}`}
                          target="_blank"
                          className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium glass-subtle hover:bg-foreground/10"
                        >
                          <FaPrint aria-hidden="true" /> {t("print")}
                        </Link>
                      </div>
                      <PrescriptionLines p={p} />
                      {p.followUpDate ? (
                        <p className="mt-2 text-xs text-muted">
                          {t("followUp")}: {dayLabel(p.followUpDate, locale, digits)}
                        </p>
                      ) : null}
                    </div>
                  ))}
                  {!v.vitals && !records.length && !prescriptions.length ? <p className="text-sm text-muted">{t("visitEmpty")}</p> : null}
                </Card>
              </li>
            );
          })}
        </ol>
      )}
      {loose.length || canCreate ? (
        <RecordsCard
          patientId={patientId}
          visitId={null}
          records={loose}
          canCreate={canCreate}
          canEdit={perms.includes(PERMISSIONS.MEDICAL_UPDATE)}
          canDelete={perms.includes(PERMISSIONS.MEDICAL_DELETE)}
        />
      ) : null}
      <Notes patientId={patientId} notes={h.notes} canCreate={canCreate} />
    </div>
  );
}
