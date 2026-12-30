"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { DOSAGE_FORM, medicineLabel, type DosageForm, type MedicineView } from "@arya-hms/shared";
import { useSaveMedicine } from "@/lib/api/medical";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { FieldError, FieldHint, Input, Label, Select } from "../ui/field";
import { useToast } from "../ui/toast";
import { useFieldErrors } from "../clinic/use-field-errors";

interface Values {
  dosageForm: DosageForm;
  name: string;
  strength: string;
  genericName: string;
}

/** Add or edit one catalog medicine. Names are stored in capitals, as printed. */
export function MedicineDialog({
  open,
  medicine,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  medicine?: MedicineView;
  initial?: Partial<Values>;
  onClose: () => void;
  onSaved?: (m: MedicineView) => void;
}) {
  return open ? <MedicineDialogBody medicine={medicine} initial={initial} onClose={onClose} onSaved={onSaved} /> : null;
}

function MedicineDialogBody({
  medicine,
  initial,
  onClose,
  onSaved,
}: {
  medicine?: MedicineView;
  initial?: Partial<Values>;
  onClose: () => void;
  onSaved?: (m: MedicineView) => void;
}) {
  const t = useTranslations("medical");
  const toast = useToast();
  const save = useSaveMedicine();
  const fe = useFieldErrors();
  const [v, setV] = useState<Values>({
    dosageForm: medicine?.dosageForm ?? initial?.dosageForm ?? "TAB",
    name: medicine?.name ?? initial?.name ?? "",
    strength: medicine?.strength ?? initial?.strength ?? "",
    genericName: medicine?.genericName ?? initial?.genericName ?? "",
  });
  const set = (patch: Partial<Values>) => setV((x) => ({ ...x, ...patch }));

  const submit = async () => {
    fe.clear();
    try {
      const m = await save.mutateAsync({ id: medicine?.id, body: v });
      toast("success", t("medicineSaved"));
      onSaved?.(m);
      onClose();
    } catch (err) {
      fe.take(err);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={medicine ? t("editMedicine") : t("addMedicine")}
      description={t("medicineHelp")}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button variant="primary" onClick={submit} loading={save.isPending} disabled={!v.name.trim()}>
            {t("save")}
          </Button>
        </>
      }
    >
      <form
        className="grid gap-4 sm:grid-cols-[8rem_1fr]"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div>
          <Label htmlFor="md-form" required>
            {t("dosageForm")}
          </Label>
          <Select id="md-form" value={v.dosageForm} onChange={(e) => set({ dosageForm: e.target.value as DosageForm })} dir="ltr">
            {DOSAGE_FORM.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="md-name" required>
            {t("medicineName")}
          </Label>
          <Input id="md-name" data-autofocus dir="ltr" maxLength={120} value={v.name} onChange={(e) => set({ name: e.target.value })} aria-invalid={!!fe.errors.name || undefined} />
          <FieldError>{fe.errors.name}</FieldError>
        </div>
        <div>
          <Label htmlFor="md-strength">{t("strength")}</Label>
          <Input id="md-strength" dir="ltr" maxLength={40} placeholder="500mg" value={v.strength} onChange={(e) => set({ strength: e.target.value })} />
          <FieldError>{fe.errors.strength}</FieldError>
        </div>
        <div>
          <Label htmlFor="md-generic">{t("genericName")}</Label>
          <Input id="md-generic" dir="ltr" maxLength={120} placeholder="Paracetamol" value={v.genericName} onChange={(e) => set({ genericName: e.target.value })} />
        </div>
        <div className="sm:col-span-2">
          <FieldHint>
            {t("printedAs")}{" "}
            <b dir="ltr" className="font-mono">
              {v.name.trim() ? medicineLabel({ dosageForm: v.dosageForm, name: v.name.trim(), strength: v.strength.trim() || null }) : "—"}
            </b>
          </FieldHint>
        </div>
        <button type="submit" hidden />
      </form>
      {fe.formError ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {fe.formError}
        </p>
      ) : null}
    </Dialog>
  );
}
