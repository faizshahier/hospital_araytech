"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { PERMISSIONS, type ClinicSettingsView, type Locale, type PageMeta } from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { useAudit, useClinicSettings, useSaveClinicSettings } from "@/lib/api/admin";
import { dateTimeLabel, digitsFor } from "@/lib/format";
import { CalendarPicker } from "@/components/site/calendar-picker";
import { MediaSlot } from "@/components/admin/cms/media-dialogs";
import { useFieldErrors } from "@/components/admin/clinic/use-field-errors";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/admin/ui/card";
import { FieldError, FieldHint, Input, Label, Select } from "@/components/admin/ui/field";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/admin/ui/states";
import { Tabs } from "@/components/admin/ui/tabs";
import { useToast } from "@/components/admin/ui/toast";

function ClinicForm({ initial }: { initial: ClinicSettingsView }) {
  const t = useTranslations("settings");
  const toast = useToast();
  const perms = useMe().data?.permissions ?? [];
  const save = useSaveClinicSettings();
  const fe = useFieldErrors();
  const [v, setV] = useState(initial);
  const [phones, setPhones] = useState(initial.letterhead.phones.join(", "));
  const set = (p: Partial<ClinicSettingsView>) => setV((x) => ({ ...x, ...p }));
  const lh = (p: Partial<ClinicSettingsView["letterhead"]>) => setV((x) => ({ ...x, letterhead: { ...x.letterhead, ...p } }));
  const err = (k: string) => fe.errors[k];
  const field = (key: keyof ClinicSettingsView["letterhead"], label: string, opts: { dir?: "ltr" | "rtl"; hint?: string; type?: string } = {}) => (
    <div>
      <Label htmlFor={`lh-${key}`}>{label}</Label>
      <Input
        id={`lh-${key}`}
        dir={opts.dir}
        type={opts.type}
        value={String(v.letterhead[key] ?? "")}
        onChange={(e) => lh({ [key]: e.target.value })}
        aria-invalid={!!err(`letterhead.${key}`) || undefined}
      />
      {opts.hint ? <FieldHint>{opts.hint}</FieldHint> : null}
      <FieldError>{err(`letterhead.${key}`)}</FieldError>
    </div>
  );

  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        fe.clear();
        try {
          const { logoUrl: _l, currency: _c, timeZone: _z, ...body } = v;
          void _l;
          void _c;
          void _z;
          const saved = await save.mutateAsync({
            ...body,
            letterhead: { ...body.letterhead, phones: phones.split(/[,،\n]/).map((p) => p.trim()).filter(Boolean) },
          });
          setV(saved);
          toast("success", t("saved"));
        } catch (er) {
          fe.take(er);
        }
      }}
    >
      <Card>
        <CardHeader title={t("clinic")} description={t("clinicHelp")} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="s-name" required>
              {t("clinicName")}
            </Label>
            <Input id="s-name" value={v.clinicName} onChange={(e) => set({ clinicName: e.target.value })} aria-invalid={!!err("clinicName") || undefined} />
            <FieldError>{err("clinicName")}</FieldError>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <span className="mb-1.5 block text-sm font-medium">{t("currency")}</span>
              <p className="h-11 content-center text-sm text-muted" dir="ltr">
                {v.currency}
              </p>
            </div>
            <div>
              <span className="mb-1.5 block text-sm font-medium">{t("timeZone")}</span>
              <p className="h-11 content-center text-sm text-muted" dir="ltr">
                {v.timeZone}
              </p>
            </div>
          </div>
          <div>
            <Label htmlFor="s-temp">{t("temperatureUnit")}</Label>
            <Select id="s-temp" value={v.temperatureUnit} onChange={(e) => set({ temperatureUnit: e.target.value as "C" | "F" })}>
              <option value="F">°F</option>
              <option value="C">°C</option>
            </Select>
            <FieldHint>{t("temperatureHint")}</FieldHint>
          </div>
          <div>
            <Label htmlFor="s-digits">{t("defaultDigits")}</Label>
            <Select id="s-digits" value={v.defaultDigitStyle} onChange={(e) => set({ defaultDigitStyle: e.target.value as "latin" | "persian" })}>
              <option value="persian">۱۲۳</option>
              <option value="latin">123</option>
            </Select>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title={t("numbering")} description={t("numberingHelp")} />
        <div className="grid gap-4 sm:grid-cols-3">
          {(
            [
              ["patientCodePrefix", t("patientCodePrefix"), "P00042"],
              ["visitNoPrefix", t("visitNoPrefix"), "OP00042"],
              ["receiptPrefix", t("receiptPrefix"), "R140500042"],
            ] as const
          ).map(([key, label, example]) => (
            <div key={key}>
              <Label htmlFor={`s-${key}`}>{label}</Label>
              <Input id={`s-${key}`} dir="ltr" maxLength={5} value={v[key]} onChange={(e) => set({ [key]: e.target.value.toUpperCase() })} aria-invalid={!!err(key) || undefined} />
              <FieldHint>
                {t("example")} <span dir="ltr">{example.replace(/^[A-Z]+/, v[key] || "")}</span>
              </FieldHint>
              <FieldError>{err(key)}</FieldError>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader title={t("letterhead")} description={t("letterheadHelp")} />
        <div className="grid gap-4 sm:grid-cols-2">
          {field("doctorNameEn", t("doctorNameEn"), { dir: "ltr" })}
          {field("doctorNameFa", t("doctorNameFa"), { dir: "rtl" })}
          {field("specialtyEn", t("specialtyEn"), { dir: "ltr" })}
          {field("specialtyFa", t("specialtyFa"), { dir: "rtl" })}
          <div>
            <Label htmlFor="lh-phones">{t("phones")}</Label>
            <Input id="lh-phones" dir="ltr" value={phones} onChange={(e) => setPhones(e.target.value)} aria-invalid={!!Object.keys(fe.errors).find((k) => k.startsWith("letterhead.phones")) || undefined} />
            <FieldHint>{t("phonesHint")}</FieldHint>
            <FieldError>{Object.entries(fe.errors).find(([k]) => k.startsWith("letterhead.phones"))?.[1]}</FieldError>
          </div>
          {field("email", t("email"), { dir: "ltr", type: "email" })}
          {field("address", t("address"), { dir: "ltr", hint: t("addressHint") })}
          {field("social", t("social"), { dir: "ltr" })}
          <div className="sm:col-span-2">
            {perms.includes(PERMISSIONS.CMS_EDIT) ? (
              <MediaSlot label={t("logo")} mediaId={v.letterhead.logoMediaId} onChange={(id) => lh({ logoMediaId: id })} />
            ) : (
              <p className="text-sm text-muted">{t("logoNeedsCms")}</p>
            )}
            <FieldError>{err("letterhead.logoMediaId")}</FieldError>
          </div>
        </div>
      </Card>
      <FieldError>{fe.formError}</FieldError>
      <div className="flex justify-end">
        <Button type="submit" variant="primary" loading={save.isPending}>
          {t("save")}
        </Button>
      </div>
    </form>
  );
}

function ClinicTab() {
  const settings = useClinicSettings();
  if (settings.isPending) return <LoadingBlock rows={6} />;
  if (settings.isError) return <ErrorState error={settings.error} onRetry={() => settings.refetch()} />;
  return <ClinicForm initial={settings.data} />;
}

function AuditTab() {
  const t = useTranslations("settings");
  const ta = useTranslations("activity");
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  const [source, setSource] = useState<"audit" | "activity">("audit");
  const [action, setAction] = useState("");
  const [entityText, setEntityText] = useState("");
  const [entityType, setEntityType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    const h = setTimeout(() => setEntityType(entityText.trim()), 300);
    return () => clearTimeout(h);
  }, [entityText]);
  const list = useAudit({ source, action, entityType, from, to, page, pageSize: 50 });
  const meta = list.data?.meta as PageMeta | undefined;
  const actions = source === "audit" ? ["create", "update", "delete", "view"] : ["auth", "patient", "appointment", "payment", "prescription", "receipt", "report", "cms", "user", "role"];

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Tabs
          label={t("auditSource")}
          value={source}
          onChange={(s) => {
            setSource(s);
            setAction("");
            setPage(1);
          }}
          tabs={[
            { key: "audit", label: t("auditTrail") },
            { key: "activity", label: t("activityLog") },
          ]}
        />
        <div>
          <Label htmlFor="au-action">{t("action")}</Label>
          <Select id="au-action" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
            <option value="">{t("allActions")}</option>
            {actions.map((a) => (
              <option key={a} value={source === "activity" ? `${a}.` : a}>
                {t.has(`actions.${a}` as "actions.create") ? t(`actions.${a}` as "actions.create") : a}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="au-entity">{t("entity")}</Label>
          <Input id="au-entity" dir="ltr" placeholder="patients" value={entityText} onChange={(e) => { setEntityText(e.target.value); setPage(1); }} className="w-40" />
        </div>
        <div className="min-w-44">
          <Label htmlFor="au-from">{t("from")}</Label>
          <CalendarPicker id="au-from" value={from} onChange={(d) => { setFrom(d); setPage(1); }} maxDaysAhead={0} minDaysBack={730} />
        </div>
        <div className="min-w-44">
          <Label htmlFor="au-to">{t("to")}</Label>
          <CalendarPicker id="au-to" value={to} onChange={(d) => { setTo(d); setPage(1); }} maxDaysAhead={0} minDaysBack={730} />
        </div>
      </div>
      <p className="mb-3 text-xs text-muted">{source === "audit" ? t("auditHelp") : t("activityHelp")}</p>
      {list.isPending ? (
        <LoadingBlock rows={6} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !list.data.data.length ? (
        <EmptyState title={t("noEntries")} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="py-2 pe-3 text-start font-medium">{t("when")}</th>
                <th className="py-2 pe-3 text-start font-medium">{t("who")}</th>
                <th className="py-2 pe-3 text-start font-medium">{t("action")}</th>
                <th className="py-2 pe-3 text-start font-medium">{t("entity")}</th>
                <th className="py-2 text-start font-medium">{t("details")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {list.data.data.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="py-2 pe-3 whitespace-nowrap">{dateTimeLabel(r.at, locale, digits)}</td>
                  <td className="py-2 pe-3">{r.actor ?? "—"}</td>
                  <td className="py-2 pe-3">
                    {source === "audit" ? (
                      <Badge tone={r.action === "delete" ? "danger" : r.action === "view" ? "neutral" : "info"}>{t.has(`actions.${r.action}` as "actions.create") ? t(`actions.${r.action}` as "actions.create") : r.action}</Badge>
                    ) : ta.has(r.action as "auth.login") ? (
                      ta(r.action as "auth.login")
                    ) : (
                      r.action
                    )}
                  </td>
                  <td className="py-2 pe-3" dir="ltr">
                    <span className="text-xs">{r.entityType ?? ""}</span>
                    {r.entityId ? <span className="block font-mono text-[11px] text-muted">{r.entityId.slice(0, 8)}…</span> : null}
                  </td>
                  <td className="py-2">
                    {r.details && JSON.stringify(r.details) !== "{}" ? (
                      <details>
                        <summary className="cursor-pointer text-xs text-muted">{t("show")}</summary>
                        <pre dir="ltr" className="mt-1 max-w-md overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-foreground/5 p-2 text-[11px]">
                          {JSON.stringify(r.details, null, 2)}
                        </pre>
                      </details>
                    ) : null}
                    {r.ip ? <span className="block text-[11px] text-muted" dir="ltr">{r.ip}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {meta && meta.totalPages > 1 ? (
        <nav aria-label={t("pages")} className="mt-4 flex justify-between">
          <Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t("previous")}
          </Button>
          <Button size="sm" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>
            {t("next")}
          </Button>
        </nav>
      ) : null}
    </Card>
  );
}

export default function SettingsPage() {
  const t = useTranslations("settings");
  const perms = useMe().data?.permissions ?? [];
  const canClinic = perms.includes(PERMISSIONS.SETTINGS_MANAGE);
  const canAudit = perms.includes(PERMISSIONS.AUDIT_READ);
  const [tab, setTab] = useState<"clinic" | "audit">(canClinic ? "clinic" : "audit");
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={t("title")} description={t("intro")} />
      <div className="mb-5">
        <Tabs
          label={t("title")}
          value={tab}
          onChange={setTab}
          tabs={[...(canClinic ? [{ key: "clinic" as const, label: t("tabs.clinic") }] : []), ...(canAudit ? [{ key: "audit" as const, label: t("tabs.audit") }] : [])]}
        />
      </div>
      {tab === "clinic" && canClinic ? <ClinicTab /> : null}
      {tab === "audit" && canAudit ? <AuditTab /> : null}
    </div>
  );
}
