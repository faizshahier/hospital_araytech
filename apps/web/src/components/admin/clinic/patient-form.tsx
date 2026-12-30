"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import {
  BLOOD_GROUPS,
  GUARDIAN_RELATION,
  LOCALES,
  LOCALE_INFO,
  PERSON_TITLE,
  SEX,
  formatDigits,
  parseCalendarDate,
  type CreatePatientInput,
  type Locale,
  type PatientProfile,
} from "@arya-hms/shared";
import { useDoctors } from "@/lib/api/clinic";
import { useSpecialties } from "@/lib/api/doctors";
import { isoToCal } from "@/lib/calendar";
import { FieldError, FieldHint, Input, Label, Select } from "../ui/field";
import { doctorName, kabulDate } from "@/lib/format";

/** Typed date of birth (Solar Hijri in fa/ps, Gregorian in en) → ISO "YYYY-MM-DD", or undefined if not parseable. */
function parseDob(text: string, locale: Locale): string | null | undefined {
  if (!text.trim()) return null;
  const instant = parseCalendarDate(text, LOCALE_INFO[locale].calendar);
  return instant ? kabulDate(instant) : undefined;
}

function showDob(iso: string | null | undefined, locale: Locale): string {
  if (!iso) return "";
  const c = isoToCal(iso, LOCALE_INFO[locale].calendar);
  const p = (n: number) => String(n).padStart(2, "0");
  return locale === "en" ? iso : formatDigits(`${c.y}/${p(c.m)}/${p(c.d)}`, "persian");
}

export type PatientFormValues = CreatePatientInput;

/**
 * Registration / edit form. Validation runs on the server (same Zod schema); `errors` maps field → message.
 * Only a name (Dari/Pashto or Latin letters) and sex are required. The Latin name is asked for again when printing.
 */
export function PatientForm({
  initial,
  errors,
  onChange,
  idPrefix = "pf",
}: {
  initial?: Partial<PatientProfile> & { phone?: string | null };
  errors: Record<string, string>;
  onChange: (values: PatientFormValues | null) => void;
  idPrefix?: string;
}) {
  const t = useTranslations("patients");
  const locale = useLocale() as Locale;
  const doctors = useDoctors();
  const specialties = useSpecialties();
  const [v, setV] = useState({
    title: initial?.title ?? "",
    nameLatin: initial?.nameLatin ?? "",
    nameLocal: initial?.nameLocal ?? "",
    fatherName: initial?.fatherName ?? "",
    specialtyId: initial?.specialtyId ?? "",
    doctorId: initial?.doctorId ?? "",
    sex: initial?.sex ?? "",
    dob: showDob(initial?.dateOfBirth, locale),
    estimatedAgeYears: initial?.estimatedAgeYears != null ? String(initial.estimatedAgeYears) : "",
    guardianRelation: initial?.guardianRelation ?? "",
    guardianNameLatin: initial?.guardianNameLatin ?? "",
    phone: initial?.phone ?? "",
    nationalId: initial?.nationalId ?? "",
    preferredLocale: (initial?.preferredLocale as Locale | undefined) ?? "fa",
    address: initial?.address ?? "",
    bloodGroup: initial?.bloodGroup ?? "",
  });
  const [dobError, setDobError] = useState(false);

  const update = (patch: Partial<typeof v>) => {
    const next = { ...v, ...patch };
    setV(next);
    const dob = parseDob(next.dob, locale);
    setDobError(dob === undefined);
    onChange({
      title: (next.title || null) as CreatePatientInput["title"],
      nameLatin: next.nameLatin || null,
      nameLocal: next.nameLocal || null,
      fatherName: next.fatherName || null,
      specialtyId: next.specialtyId || null,
      doctorId: next.doctorId || null,
      sex: next.sex as CreatePatientInput["sex"],
      dateOfBirth: dob ?? null,
      estimatedAgeYears: next.estimatedAgeYears === "" ? null : Number(formatDigits(next.estimatedAgeYears, "latin")),
      guardianRelation: (next.guardianRelation || null) as CreatePatientInput["guardianRelation"],
      guardianNameLatin: next.guardianNameLatin || null,
      phone: next.phone || null,
      nationalId: next.nationalId || null,
      preferredLocale: next.preferredLocale,
      address: next.address || null,
      bloodGroup: (next.bloodGroup || null) as CreatePatientInput["bloodGroup"],
    });
  };

  // Choosing a department lists only its doctors; a doctor outside the department is cleared.
  const doctorList = (doctors.data ?? []).filter((d) => !v.specialtyId || d.specialtyIds.includes(v.specialtyId) || d.id === v.doctorId);
  const chooseSpecialty = (specialtyId: string) => {
    const doctor = (doctors.data ?? []).find((d) => d.id === v.doctorId);
    update({ specialtyId, doctorId: doctor && specialtyId && !doctor.specialtyIds.includes(specialtyId) ? "" : v.doctorId });
  };
  const specialtyName = (name: Record<string, string>) => name[locale]?.trim() || name.en || "";

  const id = (k: string) => `${idPrefix}-${k}`;
  const err = (k: string) => (errors[k] ? { "aria-invalid": true, "aria-describedby": `${id(k)}-e` } : {});

  return (
    <div className="grid gap-4 sm:grid-cols-6">
      <div className="sm:col-span-1">
        <Label htmlFor={id("title")}>{t("fields.title")}</Label>
        <Select id={id("title")} value={v.title} onChange={(e) => update({ title: e.target.value })}>
          <option value="">—</option>
          {PERSON_TITLE.map((x) => (
            <option key={x} value={x}>
              {t(`titles.${x}`)}
            </option>
          ))}
        </Select>
      </div>
      <div className="sm:col-span-3">
        <Label htmlFor={id("nameLocal")}>{t("fields.nameLocal")}</Label>
        <Input id={id("nameLocal")} dir="rtl" lang="fa-AF" autoComplete="off" value={v.nameLocal} onChange={(e) => update({ nameLocal: e.target.value })} {...err("nameLocal")} />
        <FieldError id={`${id("nameLocal")}-e`}>{errors.nameLocal}</FieldError>
        {!errors.nameLocal ? <FieldHint>{t("hints.nameOneOf")}</FieldHint> : null}
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor={id("nameLatin")}>{t("fields.nameLatin")}</Label>
        <Input id={id("nameLatin")} dir="ltr" lang="en" autoComplete="off" value={v.nameLatin} onChange={(e) => update({ nameLatin: e.target.value })} {...err("nameLatin")} />
        <FieldError id={`${id("nameLatin")}-e`}>{errors.nameLatin}</FieldError>
        {!errors.nameLatin ? <FieldHint>{t("hints.nameLatin")}</FieldHint> : null}
      </div>

      <div className="sm:col-span-4">
        <Label htmlFor={id("fatherName")}>{t("fields.fatherName")}</Label>
        <Input id={id("fatherName")} autoComplete="off" value={v.fatherName} onChange={(e) => update({ fatherName: e.target.value })} {...err("fatherName")} />
        <FieldError id={`${id("fatherName")}-e`}>{errors.fatherName}</FieldError>
      </div>

      <div className="sm:col-span-2">
        <Label htmlFor={id("sex")} required>
          {t("fields.sex")}
        </Label>
        <Select id={id("sex")} value={v.sex} onChange={(e) => update({ sex: e.target.value })} {...err("sex")}>
          <option value="">—</option>
          {SEX.map((x) => (
            <option key={x} value={x}>
              {t(`sexes.${x}`)}
            </option>
          ))}
        </Select>
        <FieldError id={`${id("sex")}-e`}>{errors.sex}</FieldError>
      </div>
      <div className="sm:col-span-3">
        <Label htmlFor={id("dob")}>{t("fields.dateOfBirth")}</Label>
        <Input
          id={id("dob")}
          dir="ltr"
          inputMode="numeric"
          placeholder={locale === "en" ? "1980-05-01" : "۱۳۵۹/۰۲/۱۱"}
          value={v.dob}
          onChange={(e) => update({ dob: e.target.value })}
          aria-invalid={dobError || !!errors.dateOfBirth || undefined}
          aria-describedby={`${id("dob")}-h`}
        />
        <FieldError>{dobError ? t("hints.dobFormat") : errors.dateOfBirth}</FieldError>
        {!dobError && !errors.dateOfBirth ? <FieldHint id={`${id("dob")}-h`}>{t("hints.dobOrAge")}</FieldHint> : null}
      </div>
      <div className="sm:col-span-3">
        <Label htmlFor={id("age")}>{t("fields.estimatedAge")}</Label>
        <Input
          id={id("age")}
          dir="ltr"
          inputMode="numeric"
          disabled={!!v.dob.trim()}
          value={v.estimatedAgeYears}
          onChange={(e) => update({ estimatedAgeYears: e.target.value.replace(/[^\d۰-۹]/g, "").slice(0, 3) })}
          {...err("estimatedAgeYears")}
        />
        <FieldError id={`${id("estimatedAgeYears")}-e`}>{errors.estimatedAgeYears}</FieldError>
      </div>

      <div className="sm:col-span-3">
        <Label htmlFor={id("specialtyId")}>{t("fields.department")}</Label>
        <Select id={id("specialtyId")} value={v.specialtyId} onChange={(e) => chooseSpecialty(e.target.value)} {...err("specialtyId")}>
          <option value="">—</option>
          {(specialties.data ?? []).map((sp) => (
            <option key={sp.id} value={sp.id}>
              {specialtyName(sp.name)}
            </option>
          ))}
        </Select>
        <FieldError id={`${id("specialtyId")}-e`}>{errors.specialtyId}</FieldError>
      </div>
      <div className="sm:col-span-3">
        <Label htmlFor={id("doctorId")}>{t("fields.doctor")}</Label>
        <Select id={id("doctorId")} value={v.doctorId} onChange={(e) => update({ doctorId: e.target.value })} {...err("doctorId")}>
          <option value="">—</option>
          {doctorList.map((d) => (
            <option key={d.id} value={d.id}>
              {doctorName(d, locale)}
            </option>
          ))}
        </Select>
        <FieldError id={`${id("doctorId")}-e`}>{errors.doctorId}</FieldError>
        {!errors.doctorId ? <FieldHint>{t("hints.doctor")}</FieldHint> : null}
      </div>

      <div className="sm:col-span-2">
        <Label htmlFor={id("guardianRelation")}>{t("fields.guardianRelation")}</Label>
        <Select id={id("guardianRelation")} value={v.guardianRelation} onChange={(e) => update({ guardianRelation: e.target.value })}>
          <option value="">—</option>
          {GUARDIAN_RELATION.map((x) => (
            <option key={x} value={x}>
              {t(`guardians.${x}`)}
            </option>
          ))}
        </Select>
      </div>
      <div className="sm:col-span-4">
        <Label htmlFor={id("guardianNameLatin")}>{t("fields.guardianNameLatin")}</Label>
        <Input id={id("guardianNameLatin")} dir="ltr" lang="en" value={v.guardianNameLatin} onChange={(e) => update({ guardianNameLatin: e.target.value })} {...err("guardianNameLatin")} />
        <FieldError id={`${id("guardianNameLatin")}-e`}>{errors.guardianNameLatin}</FieldError>
      </div>

      <div className="sm:col-span-3">
        <Label htmlFor={id("phone")}>{t("fields.phone")}</Label>
        <Input id={id("phone")} type="tel" dir="ltr" inputMode="tel" value={v.phone} onChange={(e) => update({ phone: e.target.value })} {...err("phone")} />
        <FieldError id={`${id("phone")}-e`}>{errors.phone}</FieldError>
      </div>
      <div className="sm:col-span-3">
        <Label htmlFor={id("nationalId")}>{t("fields.nationalId")}</Label>
        <Input id={id("nationalId")} dir="ltr" autoComplete="off" value={v.nationalId} onChange={(e) => update({ nationalId: e.target.value })} />
        <FieldHint>{t("hints.nationalId")}</FieldHint>
      </div>

      <div className="sm:col-span-2">
        <Label htmlFor={id("lang")}>{t("fields.preferredLocale")}</Label>
        <Select id={id("lang")} value={v.preferredLocale} onChange={(e) => update({ preferredLocale: e.target.value as Locale })}>
          {LOCALES.map((l) => (
            <option key={l} value={l}>
              {LOCALE_INFO[l].nativeName}
            </option>
          ))}
        </Select>
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor={id("blood")}>{t("fields.bloodGroup")}</Label>
        <Select id={id("blood")} dir="ltr" value={v.bloodGroup} onChange={(e) => update({ bloodGroup: e.target.value })}>
          <option value="">—</option>
          {BLOOD_GROUPS.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </Select>
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor={id("address")}>{t("fields.address")}</Label>
        <Input id={id("address")} value={v.address} onChange={(e) => update({ address: e.target.value })} />
      </div>
    </div>
  );
}
