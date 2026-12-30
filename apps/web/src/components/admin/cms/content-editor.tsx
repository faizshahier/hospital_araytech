"use client";

import { useTranslations } from "next-intl";
import { FaPlus, FaTrashCan } from "react-icons/fa6";
import { LOCALE_INFO, type Locale, type PerLocale } from "@arya-hms/shared";
import { Button, IconButton } from "../ui/button";
import { inputClass } from "../ui/field";
import { EDIT_ORDER, LocaleFields } from "../ui/locale-fields";

type Obj = Record<string, unknown>;
export type Translations = PerLocale<Obj>;
type Path = (string | number)[];

function getAt(value: unknown, path: Path): unknown {
  return path.reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string | number, unknown>)[k] : undefined), value);
}

/** Immutable set: returns a copy of `value` with `path` replaced. Creates objects/arrays on the way. */
function setAt(value: unknown, path: Path, next: unknown): unknown {
  if (!path.length) return next;
  const [head, ...rest] = path;
  if (typeof head === "number") {
    const arr = Array.isArray(value) ? [...value] : [];
    arr[head] = setAt(arr[head], rest, next);
    return arr;
  }
  const obj = value && typeof value === "object" && !Array.isArray(value) ? { ...(value as Obj) } : {};
  obj[head as string] = setAt(obj[head as string], rest, next);
  return obj;
}

/** An empty copy of a value's shape (strings → "", booleans → false). Used when adding list items. */
function blank(value: unknown): unknown {
  if (typeof value === "string") return "";
  if (typeof value === "boolean") return false;
  if (Array.isArray(value)) return [];
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value as Obj).map(([k, v]) => [k, blank(v)]));
  return value;
}

const LONG_KEYS = new Set(["text", "bio", "body", "note", "answer", "disclaimer", "cardText", "first", "summary", "hoursText"]);

function humanize(key: string): string {
  return key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
}

/**
 * Edits a section's content in all three languages from its shape:
 * text → three fields side by side; lists of text → aligned rows; lists of objects (e.g. heading parts,
 * statistics) → one column per language, because the parts can differ between languages.
 */
export function ContentEditor({ value, onChange }: { value: Translations; onChange: (next: Translations) => void }) {
  const t = useTranslations("cms");
  const template = (value.en ?? value.fa ?? value.ps ?? {}) as Obj;

  const label = (key: string | number) => {
    if (typeof key === "number") return `#${key + 1}`;
    const k = `fields.${key}` as "fields.title";
    return t.has(k) ? t(k) : humanize(key);
  };

  const update = (locale: Locale, path: Path, next: unknown) => {
    onChange({ ...value, [locale]: setAt(value[locale] ?? {}, path, next) as Obj });
  };
  const updateAll = (fn: (current: unknown, locale: Locale) => unknown, path: Path) => {
    const out: Translations = { ...value };
    for (const l of EDIT_ORDER) out[l] = setAt(value[l] ?? {}, path, fn(getAt(value[l], path), l)) as Obj;
    onChange(out);
  };

  const render = (node: unknown, path: Path, key: string | number): React.ReactNode => {
    const name = label(key);
    if (typeof node === "string") {
      const values = Object.fromEntries(EDIT_ORDER.map((l) => [l, (getAt(value[l], path) as string | undefined) ?? ""]));
      const long = LONG_KEYS.has(String(key)) || EDIT_ORDER.some((l) => (values[l] ?? "").length > 90);
      return <LocaleFields key={path.join(".")} label={name} values={values} multiline={long} rows={long ? 4 : 2} onChange={(l, v) => update(l, path, v)} />;
    }

    if (Array.isArray(node) && node.every((x) => typeof x === "string")) {
      const length = Math.max(...EDIT_ORDER.map((l) => ((getAt(value[l], path) as unknown[] | undefined) ?? []).length), 0);
      return (
        <fieldset key={path.join(".")} className="glass-subtle space-y-4 rounded-2xl p-4">
          <legend className="px-1 text-sm font-semibold">{name}</legend>
          {Array.from({ length }, (_, i) => (
            <div key={i} className="flex items-start gap-2">
              <div className="min-w-0 flex-1">{render("", [...path, i], i)}</div>
              <IconButton
                label={t("removeItem")}
                className="mt-6"
                onClick={() => updateAll((arr) => ((arr as unknown[] | undefined) ?? []).filter((_, j) => j !== i), path)}
              >
                <FaTrashCan aria-hidden="true" />
              </IconButton>
            </div>
          ))}
          <Button size="sm" icon={<FaPlus aria-hidden="true" />} onClick={() => updateAll((arr) => [...((arr as unknown[] | undefined) ?? []), ""], path)}>
            {t("addItem")}
          </Button>
        </fieldset>
      );
    }

    if (Array.isArray(node)) {
      // Lists of objects: each language edited on its own.
      const sample = node[0];
      return (
        <fieldset key={path.join(".")} className="glass-subtle rounded-2xl p-4">
          <legend className="px-1 text-sm font-semibold">{name}</legend>
          <div className="grid gap-4 lg:grid-cols-3">
            {EDIT_ORDER.map((l) => {
              const items = ((getAt(value[l], path) as Obj[] | undefined) ?? []) as Obj[];
              const info = LOCALE_INFO[l];
              return (
                <div key={l} dir={info.dir} lang={info.htmlLang} className="min-w-0 space-y-3">
                  <p className="text-xs font-semibold text-muted">{info.nativeName}</p>
                  {items.map((item, i) => (
                    <div key={i} className="space-y-2 rounded-xl border border-border p-3">
                      {Object.entries(item).map(([k, v]) =>
                        typeof v === "boolean" ? (
                          <label key={k} className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={v} onChange={(e) => update(l, [...path, i, k], e.target.checked)} />
                            {label(k)}
                          </label>
                        ) : (
                          <label key={k} className="block text-xs text-muted">
                            {label(k)}
                            <input
                              className={`${inputClass} mt-1`}
                              value={typeof v === "string" ? v : String(v ?? "")}
                              onChange={(e) => update(l, [...path, i, k], e.target.value)}
                            />
                          </label>
                        ),
                      )}
                      <Button size="sm" variant="ghost" icon={<FaTrashCan aria-hidden="true" />} onClick={() => update(l, path, items.filter((_, j) => j !== i))}>
                        {t("removeItem")}
                      </Button>
                    </div>
                  ))}
                  <Button size="sm" icon={<FaPlus aria-hidden="true" />} onClick={() => update(l, path, [...items, blank(sample ?? { text: "" })])}>
                    {t("addItem")}
                  </Button>
                </div>
              );
            })}
          </div>
        </fieldset>
      );
    }

    if (node && typeof node === "object") {
      return (
        <fieldset key={path.join(".")} className="glass-subtle space-y-4 rounded-2xl p-4">
          {path.length ? <legend className="px-1 text-sm font-semibold">{name}</legend> : null}
          {Object.entries(node as Obj).map(([k, v]) => render(v, [...path, k], k))}
        </fieldset>
      );
    }
    return null;
  };

  return <div className="space-y-5">{Object.entries(template).map(([k, v]) => render(v, [k], k))}</div>;
}
