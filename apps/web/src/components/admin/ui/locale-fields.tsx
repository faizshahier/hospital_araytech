"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";
import { FaTriangleExclamation } from "react-icons/fa6";
import { LOCALES, LOCALE_INFO, type Locale } from "@arya-hms/shared";
import { inputClass } from "./field";

export type LocaleValues = Partial<Record<Locale, string>>;

/** Editing order in the CMS: Dari first (default language), then Pashto, then English. */
export const EDIT_ORDER: Locale[] = ["fa", "ps", "en"];

export function isMissing(values: LocaleValues, locale: Locale): boolean {
  return !values[locale]?.trim() && LOCALES.some((l) => !!values[l]?.trim());
}

export function missingCount(values: LocaleValues): number {
  return EDIT_ORDER.filter((l) => isMissing(values, l)).length;
}

/**
 * One piece of text in Dari, Pashto and English, side by side. Each field is typed in its own direction and
 * shows a "missing translation" marker when the other languages have text and this one is empty.
 */
export function LocaleFields({
  label,
  values,
  onChange,
  multiline = false,
  rows = 3,
  maxLength,
}: {
  label: string;
  values: LocaleValues;
  onChange: (locale: Locale, value: string) => void;
  multiline?: boolean;
  rows?: number;
  maxLength?: number;
}) {
  const t = useTranslations("cms");
  const base = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="grid gap-3 lg:grid-cols-3">
        {EDIT_ORDER.map((locale) => {
          const id = `${base}-${locale}`;
          const missing = isMissing(values, locale);
          const info = LOCALE_INFO[locale];
          const common = {
            id,
            lang: info.htmlLang,
            dir: info.dir,
            value: values[locale] ?? "",
            maxLength,
            "aria-invalid": missing || undefined,
            "aria-describedby": missing ? `${id}-missing` : undefined,
            className: `${inputClass} ${info.dir === "rtl" ? "font-[family-name:var(--font-rtl)]" : ""}`,
          };
          return (
            <div key={locale} className="min-w-0">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor={id} className="text-xs font-semibold text-muted" lang={info.htmlLang}>
                  {info.nativeName}
                </label>
                {missing ? (
                  <span id={`${id}-missing`} className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                    <FaTriangleExclamation aria-hidden="true" /> {t("missingTranslation")}
                  </span>
                ) : null}
              </div>
              {multiline ? (
                <textarea rows={rows} {...common} onChange={(e) => onChange(locale, e.target.value)} />
              ) : (
                <input {...common} onChange={(e) => onChange(locale, e.target.value)} />
              )}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
