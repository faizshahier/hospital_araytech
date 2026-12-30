"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import type { DoctorSummary, Locale, PricedServiceInput, ServiceView } from "@arya-hms/shared";
import { useSaveService, useServiceCategories } from "@/lib/api/doctors";
import { doctorName } from "@/lib/format";
import { MoneyInput } from "../billing/money";
import { useFieldErrors } from "../clinic/use-field-errors";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { FieldError, FieldHint, Input, Label, Switch } from "../ui/field";
import { LocaleFields } from "../ui/locale-fields";
import { useToast } from "../ui/toast";

type L3 = { en: string; fa: string; ps: string };

interface Values {
  code: string;
  name: L3;
  category: string;
  description: L3;
  price: string;
  durationMinutes: string;
  isActive: boolean;
  doctors: Record<string, { on: boolean; price: string }>;
}

function initial(s?: ServiceView): Values {
  return {
    code: s?.code ?? "",
    name: { en: s?.name ?? "", fa: s?.nameLocal.fa ?? "", ps: s?.nameLocal.ps ?? "" },
    category: s?.category ?? "",
    description: { en: s?.description.en ?? "", fa: s?.description.fa ?? "", ps: s?.description.ps ?? "" },
    price: s?.price ?? "",
    durationMinutes: s?.durationMinutes != null ? String(s.durationMinutes) : "",
    isActive: s?.isActive ?? true,
    doctors: Object.fromEntries((s?.doctors ?? []).map((d) => [d.id, { on: true, price: d.price ?? "" }])),
  };
}

/** Add or edit a clinic service: names, category, price, length and which doctors provide it. */
export function ServiceFormDialog({ service, doctors, onClose }: { service?: ServiceView; doctors: DoctorSummary[]; onClose: () => void }) {
  const t = useTranslations("services");
  const locale = useLocale() as Locale;
  const toast = useToast();
  const save = useSaveService();
  const categories = useServiceCategories();
  const fe = useFieldErrors();
  const [v, setV] = useState<Values>(() => initial(service));
  const set = (patch: Partial<Values>) => setV((x) => ({ ...x, ...patch }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    fe.clear();
    const body: PricedServiceInput = {
      code: v.code,
      name: v.name.en,
      nameLocal: { fa: v.name.fa || null, ps: v.name.ps || null },
      category: v.category || null,
      description: v.description,
      price: v.price,
      durationMinutes: v.durationMinutes === "" ? null : Number(v.durationMinutes),
      isActive: v.isActive,
      doctors: Object.entries(v.doctors)
        .filter(([, d]) => d.on)
        .map(([doctorId, d]) => ({ doctorId, price: d.price.trim() || null })),
    };
    try {
      await save.mutateAsync({ id: service?.id, body });
      toast("success", service ? t("saved") : t("created"));
      onClose();
    } catch (err) {
      fe.take(err);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={service ? t("editService") : t("addService")}
      description={t("formHelp")}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button variant="primary" type="submit" form="service-form" loading={save.isPending}>
            {t("save")}
          </Button>
        </>
      }
    >
      <form id="service-form" onSubmit={submit} noValidate className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <div>
            <Label htmlFor="svc-code" required>
              {t("code")}
            </Label>
            <Input id="svc-code" dir="ltr" value={v.code} maxLength={20} onChange={(e) => set({ code: e.target.value.toUpperCase() })} aria-invalid={!!fe.errors.code} />
            <FieldHint>{t("codeHint")}</FieldHint>
            <FieldError>{fe.errors.code}</FieldError>
          </div>
          <div>
            <Label htmlFor="svc-category">{t("category")}</Label>
            <Input id="svc-category" list="svc-categories" value={v.category} maxLength={60} onChange={(e) => set({ category: e.target.value })} />
            <datalist id="svc-categories">
              {(categories.data ?? []).map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <FieldHint>{t("categoryHint")}</FieldHint>
            <FieldError>{fe.errors.category}</FieldError>
          </div>
        </div>

        <div>
          <LocaleFields label={t("name")} values={v.name} onChange={(l, x) => set({ name: { ...v.name, [l]: x } })} maxLength={120} />
          <FieldHint>{t("nameHint")}</FieldHint>
          <FieldError>{fe.errors.name ?? fe.errors["nameLocal.fa"] ?? fe.errors["nameLocal.ps"]}</FieldError>
        </div>

        <div>
          <LocaleFields label={t("description")} multiline rows={3} values={v.description} onChange={(l, x) => set({ description: { ...v.description, [l]: x } })} maxLength={1000} />
          <FieldHint>{t("descriptionHint")}</FieldHint>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="svc-price" required>
              {t("price")}
            </Label>
            <MoneyInput id="svc-price" value={v.price} onChange={(e) => set({ price: e.target.value })} aria-invalid={!!fe.errors.price} />
            <FieldError>{fe.errors.price}</FieldError>
          </div>
          <div>
            <Label htmlFor="svc-duration">{t("duration")}</Label>
            <Input id="svc-duration" type="number" inputMode="numeric" dir="ltr" min={5} max={480} step={5} value={v.durationMinutes} placeholder={t("durationPlaceholder")} onChange={(e) => set({ durationMinutes: e.target.value })} aria-invalid={!!fe.errors.durationMinutes} />
            <FieldError>{fe.errors.durationMinutes}</FieldError>
          </div>
          <label className="flex items-center gap-3 self-end pb-2 text-sm">
            <Switch checked={v.isActive} onChange={(x) => set({ isActive: x })} label={t("active")} />
            {t("active")}
          </label>
        </div>

        <fieldset className="glass-subtle min-w-0 rounded-[20px] p-4 sm:p-5">
          <legend className="sr-only">{t("doctors")}</legend>
          <h3 className="text-sm font-semibold" aria-hidden="true">
            {t("doctors")}
          </h3>
          <p className="mt-0.5 text-xs text-muted">{t("doctorsHint")}</p>
          {doctors.length === 0 ? (
            <p className="mt-3 text-sm text-muted">{t("noDoctorsYet")}</p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {doctors.map((d) => {
                const cur = v.doctors[d.id] ?? { on: false, price: "" };
                const name = doctorName(d, locale);
                return (
                  <li key={d.id} className="flex flex-wrap items-center gap-3 py-2">
                    <Switch checked={cur.on} onChange={(on) => set({ doctors: { ...v.doctors, [d.id]: { ...cur, on } } })} label={name} />
                    <span className={`min-w-0 flex-1 text-sm ${d.isActive ? "" : "text-muted"}`}>{name}</span>
                    {cur.on ? (
                      <MoneyInput
                        className="w-36"
                        aria-label={t("doctorPrice", { doctor: name })}
                        placeholder={t("defaultPrice")}
                        value={cur.price}
                        onChange={(e) => set({ doctors: { ...v.doctors, [d.id]: { ...cur, price: e.target.value } } })}
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          <FieldError>{fe.errors.doctors}</FieldError>
        </fieldset>
        <FieldError>{fe.formError}</FieldError>
      </form>
    </Dialog>
  );
}
