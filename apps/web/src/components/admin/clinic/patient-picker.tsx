"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { FaMagnifyingGlass, FaUserPlus, FaXmark } from "react-icons/fa6";
import { PERMISSIONS, formatDigits, type Locale, type PatientSummary } from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { usePatients } from "@/lib/api/clinic";
import { digitsFor, patientName } from "@/lib/format";
import { Button, IconButton } from "../ui/button";
import { Input, Label } from "../ui/field";
import { RegisterPatientDialog } from "./patient-dialogs";

/** Search-and-pick a patient (combobox), or register a new one on the spot. */
export function PatientPicker({
  value,
  onChange,
  initialQuery = "",
  error,
}: {
  value: PatientSummary | null;
  onChange: (p: PatientSummary | null) => void;
  initialQuery?: string;
  error?: string;
}) {
  const t = useTranslations("appointments");
  const locale = useLocale() as Locale;
  const me = useMe();
  const digits = digitsFor(me.data, locale);
  const canCreate = me.data?.permissions.includes(PERMISSIONS.PATIENTS_CREATE);
  const [text, setText] = useState(initialQuery);
  const [q, setQ] = useState(initialQuery);
  const [active, setActive] = useState(0);
  const [registering, setRegistering] = useState(false);
  const listId = useId();
  const inputId = useId();

  useEffect(() => {
    const id = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(id);
  }, [text]);
  const results = usePatients({ q, page: 1, pageSize: 6 });
  const items = q ? (results.data?.data ?? []) : [];

  if (value) {
    return (
      <div>
        <Label>{t("patient")}</Label>
        <div className="glass-subtle flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm">
          <span>
            <b>{patientName(value, locale)}</b>{" "}
            <span className="font-mono text-xs text-muted" dir="ltr">
              {value.patientCode}
            </span>
            {value.phone ? (
              <span className="ms-2 text-muted" dir="ltr">
                {value.phone}
              </span>
            ) : null}
          </span>
          <IconButton label={t("changePatient")} onClick={() => onChange(null)}>
            <FaXmark aria-hidden="true" />
          </IconButton>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Label htmlFor={inputId}>{t("patient")}</Label>
      <div className="relative">
        <FaMagnifyingGlass aria-hidden="true" className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <Input
          id={inputId}
          role="combobox"
          aria-expanded={items.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={items[active] ? `${listId}-${items[active].id}` : undefined}
          aria-invalid={!!error || undefined}
          placeholder={t("searchPatient")}
          className="ps-10"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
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
            }
          }}
        />
      </div>
      {items.length ? (
        <ul id={listId} role="listbox" className="mt-1 max-h-56 overflow-y-auto rounded-xl border border-border bg-surface p-1 text-sm">
          {items.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${p.id}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChange(p)}
              className={`cursor-pointer rounded-lg px-3 py-2 ${i === active ? "bg-primary/15" : "hover:bg-foreground/5"}`}
            >
              <b>{patientName(p, locale)}</b>{" "}
              <span className="font-mono text-xs text-muted" dir="ltr">
                {p.patientCode}
              </span>
              <span className="ms-2 text-xs text-muted">
                {p.ageYears !== null ? formatDigits(p.ageYears, digits) : "—"} · <span dir="ltr">{p.phone ?? ""}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : q && !results.isFetching ? (
        <p className="mt-1 text-sm text-muted">{t("noPatientFound")}</p>
      ) : null}
      {error ? <p className="mt-1.5 text-sm text-danger">{error}</p> : null}
      {canCreate ? (
        <Button size="sm" variant="ghost" className="mt-2" icon={<FaUserPlus aria-hidden="true" />} onClick={() => setRegistering(true)}>
          {t("registerNewPatient")}
        </Button>
      ) : null}
      <RegisterPatientDialog open={registering} onClose={() => setRegistering(false)} onCreated={(p) => onChange(p)} />
    </div>
  );
}
