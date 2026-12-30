"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { PERMISSIONS } from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import { useUpdatePatient } from "@/lib/api/clinic";
import { Button } from "../ui/button";
import { ErrorState } from "../ui/states";
import { useFieldErrors } from "./use-field-errors";

/**
 * Print error screen. When the patient has no name in Latin letters (PRINT_NAME_REQUIRED) and the user may edit
 * patients, it asks for the name right here and then retries the print; any other error shows the usual message.
 */
export function PrintErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const patientId =
    error instanceof ApiError && error.code === "PRINT_NAME_REQUIRED" ? ((error.details as { patientId?: string } | undefined)?.patientId ?? null) : null;
  const canEdit = useMe().data?.permissions.includes(PERMISSIONS.PATIENTS_UPDATE) ?? false;
  if (!patientId || !canEdit) return <ErrorState error={error} onRetry={onRetry} />;
  return <LatinNameForm patientId={patientId} onSaved={onRetry} />;
}

function LatinNameForm({ patientId, onSaved }: { patientId: string; onSaved: () => void }) {
  const t = useTranslations("patients");
  const rtl = useLocale() !== "en";
  const update = useUpdatePatient(patientId);
  const fe = useFieldErrors();
  const [name, setName] = useState("");

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    fe.clear();
    try {
      await update.mutateAsync({ nameLatin: name });
      onSaved();
    } catch (err) {
      fe.take(err);
    }
  };

  return (
    // The print page is always light and left-to-right; this form follows the screen language instead.
    <form onSubmit={save} dir={rtl ? "rtl" : "ltr"} lang={rtl ? "fa-AF" : "en"} className="grid gap-3 text-start text-black">
      <h2 className="text-base font-bold">{t("printName.title")}</h2>
      <p className="text-sm text-neutral-700">{t("printName.help")}</p>
      <div className="grid gap-1.5">
        <label htmlFor="print-name-latin" className="text-sm font-semibold">
          {t("fields.nameLatin")} <span className="text-red-700">*</span>
        </label>
        <input
          id="print-name-latin"
          dir="ltr"
          lang="en"
          autoComplete="off"
          autoFocus
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={!!fe.errors.nameLatin || undefined}
          aria-describedby="print-name-latin-h"
          className="w-full rounded-lg border border-neutral-400 bg-white px-3 py-2 text-black outline-none focus:border-neutral-900 focus:ring-2 focus:ring-neutral-900/20"
        />
        <p id="print-name-latin-h" className={`text-xs ${fe.errors.nameLatin || fe.formError ? "text-red-700" : "text-neutral-600"}`}>
          {fe.errors.nameLatin ?? fe.formError ?? t("hints.nameLatin")}
        </p>
      </div>
      <div>
        <Button type="submit" variant="primary" loading={update.isPending} disabled={!name.trim()}>
          {t("printName.save")}
        </Button>
      </div>
    </form>
  );
}
