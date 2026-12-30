"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { FaPen, FaPlus, FaTrashCan } from "react-icons/fa6";
import { formatDigits, type Locale, type SpecialtyView } from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { useDeleteSpecialty, useSaveSpecialty, useSpecialties } from "@/lib/api/doctors";
import { digitsFor, localText } from "@/lib/format";
import { useRuntimeMessage } from "@/lib/use-message";
import { useFieldErrors } from "../clinic/use-field-errors";
import { Button, IconButton } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { FieldError } from "../ui/field";
import { LocaleFields } from "../ui/locale-fields";
import { EmptyState, LoadingBlock } from "../ui/states";
import { useToast } from "../ui/toast";

type L3 = { en: string; fa: string; ps: string };

/** The list of specialties doctors can be given (names in three languages). */
export function SpecialtiesDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("doctors");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const toast = useToast();
  const message = useRuntimeMessage();
  const list = useSpecialties();
  const save = useSaveSpecialty();
  const remove = useDeleteSpecialty();
  const fe = useFieldErrors();
  const [editing, setEditing] = useState<SpecialtyView | "new" | null>(null);
  const [name, setName] = useState<L3>({ en: "", fa: "", ps: "" });

  const start = (s: SpecialtyView | "new") => {
    fe.clear();
    setEditing(s);
    setName(s === "new" ? { en: "", fa: "", ps: "" } : { en: s.name.en ?? "", fa: s.name.fa ?? "", ps: s.name.ps ?? "" });
  };

  return (
    <Dialog open onClose={onClose} size="lg" title={t("specialties")} description={t("specialtiesHelp")}>
      {editing ? (
        <div className="mb-5 rounded-2xl border border-border-strong p-4">
          <LocaleFields label={editing === "new" ? t("newSpecialty") : t("editSpecialty")} values={name} onChange={(l, v) => setName((x) => ({ ...x, [l]: v }))} maxLength={80} />
          <FieldError>{fe.errors["name.en"] ?? fe.formError}</FieldError>
          <div className="mt-3 flex justify-end gap-2">
            <Button size="sm" onClick={() => setEditing(null)}>
              {t("cancel")}
            </Button>
            <Button
              size="sm"
              variant="primary"
              loading={save.isPending}
              onClick={async () => {
                fe.clear();
                try {
                  await save.mutateAsync({ id: editing === "new" ? undefined : editing.id, body: { name } });
                  toast("success", t("specialtySaved"));
                  setEditing(null);
                } catch (err) {
                  fe.take(err);
                }
              }}
            >
              {t("save")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mb-4 flex justify-end">
          <Button size="sm" variant="primary" icon={<FaPlus aria-hidden="true" />} onClick={() => start("new")}>
            {t("addSpecialty")}
          </Button>
        </div>
      )}
      {list.isPending ? (
        <LoadingBlock rows={3} />
      ) : !list.data?.length ? (
        <EmptyState title={t("noSpecialties")} />
      ) : (
        <ul className="divide-y divide-border">
          {list.data.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span>
                <b>{localText(s.name, locale)}</b>
                <span className="ms-2 text-xs text-muted">{t("doctorCount", { count: s.doctorCount, n: formatDigits(String(s.doctorCount), digits) })}</span>
              </span>
              <span className="flex gap-1">
                <IconButton label={`${t("editSpecialty")}: ${localText(s.name, locale)}`} onClick={() => start(s)}>
                  <FaPen aria-hidden="true" />
                </IconButton>
                <IconButton
                  label={`${t("deleteSpecialty")}: ${localText(s.name, locale)}`}
                  disabled={s.doctorCount > 0 || remove.isPending}
                  title={s.doctorCount > 0 ? t("specialtyInUse") : undefined}
                  onClick={async () => {
                    try {
                      await remove.mutateAsync(s.id);
                      toast("success", t("specialtyDeleted"));
                    } catch (err) {
                      toast("error", message(err));
                    }
                  }}
                >
                  <FaTrashCan aria-hidden="true" />
                </IconButton>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
