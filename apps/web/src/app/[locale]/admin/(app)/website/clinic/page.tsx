"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { LOCALES, type OpeningDay, type SiteSettingKey } from "@arya-hms/shared";
import { ApiError } from "@/lib/api/client";
import { useCmsDocument, useSaveSetting } from "@/lib/api/cms";
import { useRuntimeMessage } from "@/lib/use-message";
import { Button } from "@/components/admin/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/admin/ui/card";
import { FieldError, FieldHint, Input, Label } from "@/components/admin/ui/field";
import { LocaleFields } from "@/components/admin/ui/locale-fields";
import { ErrorState, LoadingBlock } from "@/components/admin/ui/states";
import { useToast } from "@/components/admin/ui/toast";

type Obj = Record<string, unknown>;
const WEEK = [6, 0, 1, 2, 3, 4, 5]; // Saturday first
const str = (v: unknown) => (typeof v === "string" ? v : "");
const perLocale = (v: unknown) => Object.fromEntries(LOCALES.map((l) => [l, str((v as Obj | undefined)?.[l])]));

/** Save one settings block; field errors come back as translation keys by path. */
function useSettingSaver(key: SiteSettingKey) {
  const t = useTranslations("cms");
  const message = useRuntimeMessage();
  const toast = useToast();
  const save = useSaveSetting();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = async (value: unknown) => {
    setErrors({});
    try {
      await save.mutateAsync({ key, value });
      toast("success", t("savedDraft"));
    } catch (err) {
      const details = err instanceof ApiError ? (err.details as { path: string; message: string }[] | undefined) : undefined;
      if (details?.length) setErrors(Object.fromEntries(details.map((d) => [d.path, message(d.message)])));
      else toast("error", message(err));
    }
  };
  return { submit, errors, pending: save.isPending };
}

function ContactCard({ value }: { value: Obj }) {
  const t = useTranslations("cms");
  const { submit, errors, pending } = useSettingSaver("contact");
  const [v, setV] = useState({ phone: str(value.phone), whatsapp: str(value.whatsapp), email: str(value.email) });
  return (
    <Card aria-labelledby="contact-h">
      <CardHeader id="contact-h" title={t("clinic.contact")} />
      <div className="grid gap-4 sm:grid-cols-3">
        {(["phone", "whatsapp", "email"] as const).map((k) => (
          <div key={k}>
            <Label htmlFor={`c-${k}`}>{t(`clinic.${k}`)}</Label>
            <Input
              id={`c-${k}`}
              dir="ltr"
              type={k === "email" ? "email" : "tel"}
              value={v[k]}
              onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))}
              aria-invalid={!!errors[k]}
              aria-describedby={errors[k] ? `c-${k}-e` : undefined}
            />
            <FieldError id={`c-${k}-e`}>{errors[k]}</FieldError>
          </div>
        ))}
      </div>
      <FieldHint>{t("clinic.phoneHelp")}</FieldHint>
      <div className="mt-4 flex justify-end">
        <Button variant="primary" loading={pending} onClick={() => submit(v)}>
          {t("saveDraft")}
        </Button>
      </div>
    </Card>
  );
}

function AddressCard({ value }: { value: unknown }) {
  const t = useTranslations("cms");
  const { submit, pending } = useSettingSaver("address");
  const [v, setV] = useState(perLocale(value));
  return (
    <Card aria-labelledby="addr-h">
      <CardHeader id="addr-h" title={t("clinic.address")} />
      <LocaleFields label={t("clinic.address")} values={v} onChange={(l, x) => setV((o) => ({ ...o, [l]: x }))} maxLength={300} />
      <div className="mt-4 flex justify-end">
        <Button variant="primary" loading={pending} onClick={() => submit(v)}>
          {t("saveDraft")}
        </Button>
      </div>
    </Card>
  );
}

function HoursCard({ value }: { value: Obj }) {
  const t = useTranslations("cms");
  const tc = useTranslations("contact");
  const { submit, errors, pending } = useSettingSaver("opening_hours");
  const initial = new Map(((value.days as OpeningDay[] | undefined) ?? []).map((d) => [d.weekday, d]));
  const [days, setDays] = useState<OpeningDay[]>(
    WEEK.map((wd) => initial.get(wd) ?? { weekday: wd, open: wd === 5 ? null : "09:00", close: wd === 5 ? null : "13:00", closed: wd === 5 }),
  );
  const [note, setNote] = useState(perLocale(value.note));
  const set = (wd: number, patch: Partial<OpeningDay>) => setDays((ds) => ds.map((d) => (d.weekday === wd ? { ...d, ...patch } : d)));
  const hasErrors = Object.keys(errors).length > 0;
  return (
    <Card aria-labelledby="hours-h">
      <CardHeader id="hours-h" title={t("clinic.hours")} description={t("clinic.hoursHelp")} />
      <table className="w-full text-sm">
        <caption className="sr-only">{t("clinic.hours")}</caption>
        <thead>
          <tr className="text-start text-muted">
            <th scope="col" className="pb-2 text-start font-medium">
              {t("clinic.day")}
            </th>
            <th scope="col" className="pb-2 text-start font-medium">
              {t("clinic.closed")}
            </th>
            <th scope="col" className="pb-2 text-start font-medium">
              {t("clinic.opens")}
            </th>
            <th scope="col" className="pb-2 text-start font-medium">
              {t("clinic.closes")}
            </th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => {
            const dayName = tc(`weekdays.${d.weekday}` as "weekdays.0");
            return (
              <tr key={d.weekday} className="border-t border-border">
                <th scope="row" className="py-2 text-start font-medium">
                  {dayName}
                </th>
                <td className="py-2">
                  <input
                    type="checkbox"
                    aria-label={`${t("clinic.closed")}: ${dayName}`}
                    checked={!!d.closed}
                    onChange={(e) => set(d.weekday, e.target.checked ? { closed: true, open: null, close: null } : { closed: false, open: "09:00", close: "13:00" })}
                  />
                </td>
                <td className="py-2 pe-2">
                  <Input type="time" dir="ltr" aria-label={`${t("clinic.opens")}: ${dayName}`} disabled={!!d.closed} value={d.open ?? ""} onChange={(e) => set(d.weekday, { open: e.target.value || null })} />
                </td>
                <td className="py-2">
                  <Input type="time" dir="ltr" aria-label={`${t("clinic.closes")}: ${dayName}`} disabled={!!d.closed} value={d.close ?? ""} onChange={(e) => set(d.weekday, { close: e.target.value || null })} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {hasErrors ? <FieldError>{Object.values(errors)[0]}</FieldError> : null}
      <div className="mt-5">
        <LocaleFields label={t("clinic.hoursNote")} values={note} onChange={(l, x) => setNote((o) => ({ ...o, [l]: x }))} maxLength={300} />
      </div>
      <div className="mt-4 flex justify-end">
        <Button variant="primary" loading={pending} onClick={() => submit({ days, note })}>
          {t("saveDraft")}
        </Button>
      </div>
    </Card>
  );
}

function MapCard({ value }: { value: Obj }) {
  const t = useTranslations("cms");
  const { submit, errors, pending } = useSettingSaver("map");
  const [v, setV] = useState({
    lat: value.lat === null || value.lat === undefined ? "" : String(value.lat),
    lng: value.lng === null || value.lng === undefined ? "" : String(value.lng),
    zoom: String(value.zoom ?? 16),
    directionsUrl: str(value.directionsUrl),
    query: str(value.query),
  });
  const num = (s: string) => (s.trim() === "" ? null : Number(s));
  return (
    <Card aria-labelledby="map-h">
      <CardHeader id="map-h" title={t("clinic.map")} description={t("clinic.mapHelp")} />
      <div className="grid gap-4 sm:grid-cols-3">
        {(["lat", "lng", "zoom"] as const).map((k) => (
          <div key={k}>
            <Label htmlFor={`m-${k}`}>{t(`clinic.${k}`)}</Label>
            <Input id={`m-${k}`} dir="ltr" inputMode="decimal" value={v[k]} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))} aria-invalid={!!errors[k]} />
            <FieldError>{errors[k]}</FieldError>
          </div>
        ))}
        <div className="sm:col-span-3">
          <Label htmlFor="m-query">{t("clinic.query")}</Label>
          <Input id="m-query" dir="ltr" value={v.query} onChange={(e) => setV((x) => ({ ...x, query: e.target.value }))} />
        </div>
        <div className="sm:col-span-3">
          <Label htmlFor="m-dir">{t("clinic.directionsUrl")}</Label>
          <Input id="m-dir" dir="ltr" type="url" value={v.directionsUrl} onChange={(e) => setV((x) => ({ ...x, directionsUrl: e.target.value }))} aria-invalid={!!errors.directionsUrl} />
          <FieldError>{errors.directionsUrl}</FieldError>
        </div>
      </div>
      <div className="mt-4 flex justify-end">
        <Button
          variant="primary"
          loading={pending}
          onClick={() => submit({ lat: num(v.lat), lng: num(v.lng), zoom: Number(v.zoom) || 16, directionsUrl: v.directionsUrl.trim(), query: v.query.trim() })}
        >
          {t("saveDraft")}
        </Button>
      </div>
    </Card>
  );
}

function SocialCard({ value }: { value: Obj }) {
  const t = useTranslations("cms");
  const { submit, errors, pending } = useSettingSaver("social");
  const [v, setV] = useState({ facebook: str(value.facebook), instagram: str(value.instagram), youtube: str(value.youtube) });
  return (
    <Card aria-labelledby="social-h">
      <CardHeader id="social-h" title={t("clinic.social")} />
      <div className="grid gap-4 sm:grid-cols-3">
        {(["facebook", "instagram", "youtube"] as const).map((k) => (
          <div key={k}>
            <Label htmlFor={`s-${k}`}>{k.charAt(0).toUpperCase() + k.slice(1)}</Label>
            <Input id={`s-${k}`} dir="ltr" type="url" placeholder="https://" value={v[k]} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))} aria-invalid={!!errors[k]} />
            <FieldError>{errors[k]}</FieldError>
          </div>
        ))}
      </div>
      <div className="mt-4 flex justify-end">
        <Button variant="primary" loading={pending} onClick={() => submit(v)}>
          {t("saveDraft")}
        </Button>
      </div>
    </Card>
  );
}

export default function ClinicInfoPage() {
  const t = useTranslations("cms");
  const doc = useCmsDocument();
  if (doc.isPending) return <LoadingBlock rows={5} />;
  if (doc.isError) return <ErrorState error={doc.error} onRetry={() => doc.refetch()} />;
  const s = doc.data.settings as Record<string, Obj>;
  return (
    <>
      <PageHeader title={t("tabs.clinic")} description={t("clinicIntro")} />
      <div className="space-y-5">
        <ContactCard value={s.contact ?? {}} />
        <AddressCard value={s.address ?? {}} />
        <HoursCard value={s.opening_hours ?? {}} />
        <MapCard value={s.map ?? {}} />
        <SocialCard value={s.social ?? {}} />
      </div>
    </>
  );
}
