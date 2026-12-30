"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { FaCamera, FaPlus, FaTrashCan, FaUserDoctor } from "react-icons/fa6";
import type { DoctorDetail, DoctorInput, Locale } from "@arya-hms/shared";
import { uploadDoctorPhoto, useAllServices, useLinkableUsers, useSaveDoctor, useSaveSpecialty, useSpecialties } from "@/lib/api/doctors";
import { localText, serviceName } from "@/lib/format";
import { useRuntimeMessage } from "@/lib/use-message";
import { Money, MoneyInput } from "../billing/money";
import { useFieldErrors } from "../clinic/use-field-errors";
import { Button, IconButton } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { FieldError, FieldHint, Input, Label, Select, Switch } from "../ui/field";
import { LocaleFields } from "../ui/locale-fields";
import { Skeleton } from "../ui/states";
import { useToast } from "../ui/toast";

type L3 = { en: string; fa: string; ps: string };
const l3 = (v?: Record<string, string>): L3 => ({ en: v?.en ?? "", fa: v?.fa ?? "", ps: v?.ps ?? "" });

interface Values {
  nameLatin: string;
  nameLocal: { fa: string; ps: string };
  professionalTitle: L3;
  slug: string;
  photo: { id: string; url: string } | null;
  phone: string;
  address: string;
  bio: L3;
  qualifications: L3;
  experienceYears: string;
  specialtyIds: string[];
  services: Record<string, { on: boolean; price: string }>;
  userId: string;
  isActive: boolean;
  showOnWebsite: boolean;
  onlineBooking: boolean;
  displayOrder: string;
}

function initial(d?: DoctorDetail): Values {
  return {
    nameLatin: d?.nameLatin ?? "",
    nameLocal: { fa: d?.nameLocal.fa ?? "", ps: d?.nameLocal.ps ?? "" },
    professionalTitle: l3(d?.professionalTitle),
    slug: d?.slug ?? "",
    photo: d?.photoMediaId && d.photoUrl ? { id: d.photoMediaId, url: d.thumbUrl ?? d.photoUrl } : null,
    phone: d?.phone ?? "",
    address: d?.address ?? "",
    bio: l3(d?.bio),
    qualifications: l3(d?.qualifications),
    experienceYears: d?.experienceYears != null ? String(d.experienceYears) : "",
    specialtyIds: d?.specialtyIds ?? [],
    services: Object.fromEntries((d?.services ?? []).map((s) => [s.serviceId, { on: true, price: s.price ?? "" }])),
    userId: d?.userId ?? "",
    isActive: d?.isActive ?? true,
    showOnWebsite: d?.showOnWebsite ?? true,
    onlineBooking: d?.onlineBooking ?? true,
    displayOrder: String(d?.displayOrder ?? 0),
  };
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="glass-subtle min-w-0 rounded-[20px] p-4 sm:p-5">
      <legend className="sr-only">{title}</legend>
      <h3 className="text-sm font-semibold" aria-hidden="true">
        {title}
      </h3>
      {hint ? <p className="mt-0.5 text-xs text-muted">{hint}</p> : null}
      <div className="mt-4 space-y-4">{children}</div>
    </fieldset>
  );
}

function NewSpecialty({ onCreated }: { onCreated: (id: string) => void }) {
  const t = useTranslations("doctors");
  const save = useSaveSpecialty();
  const fe = useFieldErrors();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState<L3>({ en: "", fa: "", ps: "" });
  if (!open)
    return (
      <Button size="sm" variant="ghost" icon={<FaPlus aria-hidden="true" />} onClick={() => setOpen(true)}>
        {t("addSpecialty")}
      </Button>
    );
  return (
    <div className="rounded-2xl border border-dashed border-border-strong p-3">
      <LocaleFields label={t("newSpecialty")} values={name} onChange={(l, v) => setName((x) => ({ ...x, [l]: v }))} maxLength={80} />
      <FieldError>{fe.errors["name.en"] ?? fe.formError}</FieldError>
      <div className="mt-3 flex justify-end gap-2">
        <Button size="sm" onClick={() => setOpen(false)}>
          {t("cancel")}
        </Button>
        <Button
          size="sm"
          variant="primary"
          loading={save.isPending}
          onClick={async () => {
            fe.clear();
            try {
              const s = await save.mutateAsync({ body: { name } });
              onCreated(s.id);
              setName({ en: "", fa: "", ps: "" });
              setOpen(false);
            } catch (err) {
              fe.take(err);
            }
          }}
        >
          {t("addSpecialty")}
        </Button>
      </div>
    </div>
  );
}

/** Add or edit a doctor: profile, photo, contact, specialties, services and prices, website and account. */
export function DoctorFormDialog({ doctor, onClose, onSaved }: { doctor?: DoctorDetail; onClose: () => void; onSaved?: (d: DoctorDetail) => void }) {
  const t = useTranslations("doctors");
  const locale = useLocale() as Locale;
  const toast = useToast();
  const message = useRuntimeMessage();
  const save = useSaveDoctor();
  const fe = useFieldErrors();
  const specialties = useSpecialties();
  const services = useAllServices();
  const users = useLinkableUsers(true);
  const [v, setV] = useState<Values>(() => initial(doctor));
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<Values>) => setV((x) => ({ ...x, ...p }));
  const err = (k: string) => fe.errors[k];

  const submit = async () => {
    fe.clear();
    const body: DoctorInput = {
      nameLatin: v.nameLatin,
      nameLocal: v.nameLocal,
      professionalTitle: v.professionalTitle,
      slug: v.slug || null,
      photoMediaId: v.photo?.id ?? null,
      phone: v.phone || null,
      address: v.address || null,
      bio: v.bio,
      qualifications: v.qualifications,
      experienceYears: v.experienceYears === "" ? null : v.experienceYears,
      specialtyIds: v.specialtyIds,
      services: Object.entries(v.services)
        .filter(([, s]) => s.on)
        .map(([serviceId, s]) => ({ serviceId, price: s.price.trim() || null })),
      userId: v.userId || null,
      isActive: v.isActive,
      showOnWebsite: v.showOnWebsite,
      onlineBooking: v.onlineBooking,
      displayOrder: v.displayOrder || 0,
    };
    try {
      const saved = await save.mutateAsync({ id: doctor?.id, body });
      toast("success", doctor ? t("saved") : t("created"));
      onSaved?.(saved);
      onClose();
    } catch (e) {
      if (!fe.take(e)) return;
      // Bring the first field with an error into view.
      requestAnimationFrame(() => document.querySelector<HTMLElement>("dialog[open] [aria-invalid=true]")?.focus());
    }
  };

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoError(null);
    setUploading(true);
    try {
      const alt = { en: v.nameLatin, fa: v.nameLocal.fa, ps: v.nameLocal.ps };
      const media = await uploadDoctorPhoto(file, alt);
      set({ photo: { id: media.id, url: media.thumbUrl } });
    } catch (e) {
      const d = (e as { details?: { message?: string }[] }).details?.[0]?.message;
      setPhotoError(message(d ?? e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const text = (id: string, label: string, value: string, onChange: (x: string) => void, opts: { dir?: "ltr" | "rtl" | "auto"; required?: boolean; hint?: string; type?: string; maxLength?: number } = {}) => (
    <div>
      <Label htmlFor={`df-${id}`} required={opts.required}>
        {label}
      </Label>
      <Input
        id={`df-${id}`}
        dir={opts.dir}
        type={opts.type}
        maxLength={opts.maxLength ?? 120}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={!!err(id) || undefined}
        aria-describedby={err(id) ? `df-${id}-err` : undefined}
      />
      {opts.hint ? <FieldHint>{opts.hint}</FieldHint> : null}
      <FieldError id={`df-${id}-err`}>{err(id)}</FieldError>
    </div>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      size="xl"
      title={doctor ? t("editDoctor") : t("addDoctor")}
      description={t("formHelp")}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button variant="primary" loading={save.isPending} disabled={uploading} onClick={submit}>
            {doctor ? t("save") : t("addDoctor")}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {fe.formError ? (
          <p role="alert" className="rounded-xl bg-danger-surface px-4 py-3 text-sm text-danger">
            {fe.formError}
          </p>
        ) : null}

        <Section title={t("sections.profile")}>
          <div className="grid gap-5 md:grid-cols-[9rem_1fr]">
            <div className="flex flex-col items-center gap-2">
              <div className="grid h-32 w-32 place-items-center overflow-hidden rounded-[28px] bg-[var(--well)] text-4xl text-muted">
                {uploading ? (
                  <Skeleton className="h-full w-full" />
                ) : v.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- admin preview of the uploaded photo
                  <img src={v.photo.url} alt="" className="h-full w-full object-cover" />
                ) : (
                  <FaUserDoctor aria-hidden="true" />
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" id="df-photo" onChange={(e) => void pickPhoto(e.target.files?.[0])} />
              <div className="flex gap-1">
                <Button size="sm" icon={<FaCamera aria-hidden="true" />} onClick={() => fileRef.current?.click()} loading={uploading}>
                  {v.photo ? t("changePhoto") : t("uploadPhoto")}
                </Button>
                {v.photo ? (
                  <IconButton label={t("removePhoto")} onClick={() => set({ photo: null })}>
                    <FaTrashCan aria-hidden="true" />
                  </IconButton>
                ) : null}
              </div>
              <p className="text-center text-[11px] text-muted">{t("photoHint")}</p>
              <FieldError>{photoError ?? err("photoMediaId")}</FieldError>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {text("nameLatin", t("nameEn"), v.nameLatin, (x) => set({ nameLatin: x }), { dir: "ltr", required: true, hint: t("nameEnHint") })}
              {text("nameLocal.fa", t("nameFa"), v.nameLocal.fa, (x) => set({ nameLocal: { ...v.nameLocal, fa: x } }), { dir: "rtl" })}
              {text("nameLocal.ps", t("namePs"), v.nameLocal.ps, (x) => set({ nameLocal: { ...v.nameLocal, ps: x } }), { dir: "rtl" })}
              <div className="sm:col-span-3">
                <LocaleFields label={t("professionalTitle")} values={v.professionalTitle} onChange={(l, x) => set({ professionalTitle: { ...v.professionalTitle, [l]: x } })} maxLength={120} />
              </div>
            </div>
          </div>
        </Section>

        <Section title={t("sections.specialties")} hint={t("specialtiesHint")}>
          {specialties.isPending ? (
            <Skeleton className="h-10 w-full" />
          ) : (
            <div role="group" aria-label={t("sections.specialties")} className="flex flex-wrap gap-2">
              {(specialties.data ?? []).map((s) => {
                const on = v.specialtyIds.includes(s.id);
                const primary = v.specialtyIds[0] === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set({ specialtyIds: on ? v.specialtyIds.filter((x) => x !== s.id) : [...v.specialtyIds, s.id] })}
                    className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${on ? "bg-primary text-primary-foreground" : "bg-[var(--well)] hover:bg-foreground/10"}`}
                  >
                    {localText(s.name, locale)}
                    {primary ? <span className="ms-1.5 text-[11px] opacity-80">· {t("primary")}</span> : null}
                  </button>
                );
              })}
            </div>
          )}
          <FieldError>{err("specialtyIds")}</FieldError>
          <NewSpecialty onCreated={(id) => setV((x) => ({ ...x, specialtyIds: [...x.specialtyIds, id] }))} />
        </Section>

        <Section title={t("sections.experience")}>
          <div className="max-w-[12rem]">{text("experienceYears", t("experienceYears"), v.experienceYears, (x) => set({ experienceYears: x.replace(/[^\d۰-۹]/g, "") }), { dir: "ltr", maxLength: 2 })}</div>
          <LocaleFields label={t("qualifications")} multiline rows={4} values={v.qualifications} onChange={(l, x) => set({ qualifications: { ...v.qualifications, [l]: x } })} maxLength={3000} />
          <FieldHint>{t("qualificationsHint")}</FieldHint>
          <LocaleFields label={t("bio")} multiline rows={4} values={v.bio} onChange={(l, x) => set({ bio: { ...v.bio, [l]: x } })} maxLength={3000} />
        </Section>

        <Section title={t("sections.services")} hint={t("servicesHint")}>
          {services.isPending ? (
            <Skeleton className="h-24 w-full" />
          ) : !services.data?.length ? (
            <p className="text-sm text-muted">{t("noServicesYet")}</p>
          ) : (
            <ul className="divide-y divide-border">
              {services.data.map((s) => {
                const cur = v.services[s.id] ?? { on: false, price: "" };
                return (
                  <li key={s.id} className="grid items-center gap-2 py-2 sm:grid-cols-[auto_1fr_10rem]">
                    <Switch checked={cur.on} onChange={(on) => set({ services: { ...v.services, [s.id]: { ...cur, on } } })} label={serviceName(s, locale)} />
                    <span className="min-w-0 text-sm">
                      <b>{serviceName(s, locale)}</b>
                      <span className="ms-2 text-xs text-muted">
                        {s.category ? `${s.category} · ` : ""}
                        <Money value={s.price} />
                      </span>
                    </span>
                    {cur.on ? (
                      <MoneyInput
                        aria-label={t("ownPrice", { service: serviceName(s, locale) })}
                        placeholder={t("defaultPrice")}
                        value={cur.price}
                        onChange={(e) => set({ services: { ...v.services, [s.id]: { ...cur, price: e.target.value } } })}
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          <FieldError>{Object.entries(fe.errors).find(([k]) => k.startsWith("services"))?.[1]}</FieldError>
        </Section>

        <Section title={t("sections.contact")} hint={t("contactHint")}>
          <div className="grid gap-4 sm:grid-cols-2">
            {text("phone", t("phone"), v.phone, (x) => set({ phone: x }), { dir: "ltr", type: "tel", maxLength: 25 })}
            {text("address", t("address"), v.address, (x) => set({ address: x }), { dir: "auto", maxLength: 300 })}
          </div>
        </Section>

        <Section title={t("sections.website")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-center gap-3 text-sm">
              <Switch checked={v.showOnWebsite} onChange={(x) => set({ showOnWebsite: x })} label={t("showOnWebsite")} />
              {t("showOnWebsite")}
            </label>
            <label className="flex items-center gap-3 text-sm">
              <Switch checked={v.onlineBooking} onChange={(x) => set({ onlineBooking: x })} label={t("onlineBooking")} />
              {t("onlineBooking")}
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {text("slug", t("slug"), v.slug, (x) => set({ slug: x.toLowerCase() }), { dir: "ltr", hint: t("slugHint"), maxLength: 80 })}
            {text("displayOrder", t("displayOrder"), v.displayOrder, (x) => set({ displayOrder: x.replace(/\D/g, "") }), { dir: "ltr", hint: t("displayOrderHint"), maxLength: 4 })}
          </div>
        </Section>

        <Section title={t("sections.account")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="df-user">{t("account")}</Label>
              <Select id="df-user" value={v.userId} onChange={(e) => set({ userId: e.target.value })} aria-invalid={!!err("userId") || undefined}>
                <option value="">{t("noAccount")}</option>
                {(users.data ?? []).map((u) => (
                  <option key={u.id} value={u.id} disabled={!!u.doctorId && u.doctorId !== doctor?.id}>
                    {u.fullName} ({u.email}){u.doctorId && u.doctorId !== doctor?.id ? ` — ${t("linkedElsewhere")}` : ""}
                  </option>
                ))}
              </Select>
              <FieldHint>{t("accountHint")}</FieldHint>
              <FieldError>{err("userId")}</FieldError>
            </div>
            <label className="flex items-center gap-3 self-center text-sm">
              <Switch checked={v.isActive} onChange={(x) => set({ isActive: x })} label={t("active")} />
              <span>
                {t("active")}
                <span className="block text-xs text-muted">{t("activeHint")}</span>
              </span>
            </label>
          </div>
        </Section>
      </div>
    </Dialog>
  );
}
