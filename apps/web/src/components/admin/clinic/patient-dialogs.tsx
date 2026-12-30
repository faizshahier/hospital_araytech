"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import type { PatientProfile, PatientSummary } from "@arya-hms/shared";
import { useCreatePatient, useUpdatePatient } from "@/lib/api/clinic";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { useToast } from "../ui/toast";
import { PatientForm, type PatientFormValues } from "./patient-form";
import { useFieldErrors } from "./use-field-errors";

export function RegisterPatientDialog({
  open,
  onClose,
  onCreated,
  initial,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (p: PatientSummary) => void;
  initial?: Partial<PatientProfile>;
}) {
  const t = useTranslations("patients");
  const toast = useToast();
  const create = useCreatePatient();
  const fe = useFieldErrors();
  const [values, setValues] = useState<PatientFormValues | null>(null);

  const submit = async () => {
    fe.clear();
    try {
      const p = await create.mutateAsync(values ?? ({} as PatientFormValues));
      toast("success", t("registered", { code: p.patientCode }));
      onCreated?.(p);
      onClose();
    } catch (err) {
      fe.take(err);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title={t("register")}
      description={t("registerHelp")}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button variant="primary" onClick={submit} loading={create.isPending}>
            {t("save")}
          </Button>
        </>
      }
    >
      {open ? <PatientForm idPrefix="reg" initial={initial} errors={fe.errors} onChange={setValues} /> : null}
      {fe.formError ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {fe.formError}
        </p>
      ) : null}
    </Dialog>
  );
}

export function EditPatientDialog({ patient, open, onClose }: { patient: PatientProfile; open: boolean; onClose: () => void }) {
  const t = useTranslations("patients");
  const toast = useToast();
  const update = useUpdatePatient(patient.id);
  const fe = useFieldErrors();
  const [values, setValues] = useState<PatientFormValues | null>(null);

  const submit = async () => {
    fe.clear();
    if (!values) return onClose();
    try {
      await update.mutateAsync(values);
      toast("success", t("saved"));
      onClose();
    } catch (err) {
      fe.take(err);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title={t("edit")}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button variant="primary" onClick={submit} loading={update.isPending}>
            {t("save")}
          </Button>
        </>
      }
    >
      {open ? <PatientForm idPrefix="edit" initial={patient} errors={fe.errors} onChange={setValues} /> : null}
      {fe.formError ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {fe.formError}
        </p>
      ) : null}
    </Dialog>
  );
}
