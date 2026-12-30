"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { FaPlus, FaXmark } from "react-icons/fa6";
import { DOSAGE_FORM, PERMISSIONS, medicineLabel, type DosageForm, type MedicineView } from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { useMedicines } from "@/lib/api/medical";
import { IconButton } from "../ui/button";
import { Input } from "../ui/field";
import { MedicineDialog } from "./medicine-dialog";

/**
 * Autocomplete over the clinic's medicine catalog, so names and strengths are spelled the same on every
 * prescription (Part G3). "tab pan" narrows to tablets whose name contains "pan".
 */
export function MedicinePicker({
  id,
  value,
  onChange,
  invalid,
}: {
  id: string;
  value: MedicineView | null;
  onChange: (m: MedicineView | null) => void;
  invalid?: boolean;
}) {
  const t = useTranslations("medical");
  const me = useMe();
  const canCreate = me.data?.permissions.includes(PERMISSIONS.MEDICAL_CREATE);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [adding, setAdding] = useState(false);
  const listId = useId();

  useEffect(() => {
    const h = setTimeout(() => setQ(text.trim()), 200);
    return () => clearTimeout(h);
  }, [text]);
  const results = useMedicines({ q, limit: 8 }, open && q.length > 0);
  const items = open && q ? (results.data ?? []) : [];

  if (value) {
    return (
      <div className="flex h-11 items-center justify-between gap-2 rounded-xl border border-border bg-surface/60 ps-3 text-sm" dir="ltr">
        <span className="truncate font-medium">{medicineLabel(value)}</span>
        <IconButton label={t("changeMedicine")} onClick={() => onChange(null)}>
          <FaXmark aria-hidden="true" />
        </IconButton>
      </div>
    );
  }

  const firstWord = text.trim().split(/\s+/)[0]?.toUpperCase() ?? "";
  const guessForm = (DOSAGE_FORM as readonly string[]).includes(firstWord) ? firstWord : "";

  return (
    <div className="relative">
      <Input
        id={id}
        dir="ltr"
        role="combobox"
        aria-expanded={items.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={items[active] ? `${listId}-${items[active].id}` : undefined}
        aria-invalid={invalid || undefined}
        placeholder={t("medicineSearch")}
        autoComplete="off"
        value={text}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, items.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && items[active]) {
            e.preventDefault();
            onChange(items[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {open && q ? (
        <ul
          id={listId}
          role="listbox"
          dir="ltr"
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-border bg-surface p-1 text-sm shadow-xl"
        >
          {items.map((m, i) => (
            <li
              key={m.id}
              id={`${listId}-${m.id}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChange(m)}
              className={`cursor-pointer rounded-lg px-3 py-2 ${i === active ? "bg-primary/15" : "hover:bg-foreground/5"}`}
            >
              <b>{medicineLabel(m)}</b>
              {m.genericName ? <span className="ms-2 text-xs text-muted">{m.genericName}</span> : null}
            </li>
          ))}
          {!items.length && !results.isFetching ? <li className="px-3 py-2 text-muted">{t("noMedicineFound")}</li> : null}
          {canCreate ? (
            <li>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setAdding(true)}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-primary hover:bg-foreground/5"
              >
                <FaPlus aria-hidden="true" /> {t("addToCatalog")}
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
      <MedicineDialog
        open={adding}
        initial={{ dosageForm: (guessForm || "TAB") as DosageForm, name: guessForm ? text.trim().split(/\s+/).slice(1).join(" ") : text.trim() }}
        onClose={() => setAdding(false)}
        onSaved={(m) => {
          setAdding(false);
          onChange(m);
        }}
      />
    </div>
  );
}
