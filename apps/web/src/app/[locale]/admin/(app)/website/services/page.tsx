"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { LOCALES, slugSchema, type CmsService, type ServiceInput } from "@arya-hms/shared";
import { useCmsDocument, useSaveItem } from "@/lib/api/cms";
import { useRuntimeMessage } from "@/lib/use-message";
import { CollectionEditor } from "@/components/admin/cms/collection-editor";
import { MediaSlot } from "@/components/admin/cms/media-dialogs";
import { CmsIcon } from "@/components/site/icons";
import { Button } from "@/components/admin/ui/button";
import { Dialog } from "@/components/admin/ui/dialog";
import { FieldError, FieldHint, Input, Label, Select, Switch } from "@/components/admin/ui/field";
import { LocaleFields, missingCount } from "@/components/admin/ui/locale-fields";
import { ErrorState, LoadingBlock } from "@/components/admin/ui/states";
import { useToast } from "@/components/admin/ui/toast";

const ICONS = ["brain", "user-injured", "bone", "microchip", "user-doctor", "heart-pulse", "stethoscope"];

function ServiceForm({ item, close }: { item: CmsService | null; close: () => void }) {
  const t = useTranslations("cms");
  const message = useRuntimeMessage();
  const toast = useToast();
  const save = useSaveItem("services");
  const [slug, setSlug] = useState(item?.slug ?? "");
  const [icon, setIcon] = useState(item?.icon ?? "stethoscope");
  const [mediaId, setMediaId] = useState<string | null>(item?.mediaId ?? null);
  const [visible, setVisible] = useState(item?.isVisible ?? true);
  const field = (k: "title" | "summary" | "body") => Object.fromEntries(LOCALES.map((l) => [l, item?.translations[l]?.[k] ?? ""]));
  const [title, setTitle] = useState(field("title"));
  const [summary, setSummary] = useState(field("summary"));
  const [body, setBody] = useState(field("body"));
  const slugOk = slugSchema.safeParse(slug).success;

  const submit = async () => {
    const payload: ServiceInput = {
      slug,
      icon,
      mediaId,
      isVisible: visible,
      translations: Object.fromEntries(
        LOCALES.filter((l) => title[l] || summary[l] || body[l]).map((l) => [l, { title: title[l] ?? "", summary: summary[l] ?? "", body: body[l] ?? "" }]),
      ),
    };
    try {
      await save.mutateAsync({ id: item?.id ?? null, body: payload });
      toast("success", t("savedDraft"));
      close();
    } catch {
      /* shown below */
    }
  };

  return (
    <Dialog
      open
      onClose={close}
      size="xl"
      title={item ? t("editService") : t("addService")}
      footer={
        <>
          <Button onClick={close}>{t("cancel")}</Button>
          <Button variant="primary" onClick={submit} loading={save.isPending} disabled={!slugOk || !title.fa}>
            {t("saveDraft")}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_auto_auto]">
          <div>
            <Label htmlFor="svc-slug" required>
              {t("slug")}
            </Label>
            <Input id="svc-slug" dir="ltr" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} aria-invalid={!!slug && !slugOk} aria-describedby="svc-slug-hint" />
            <FieldHint id="svc-slug-hint">{t("slugHelp")}</FieldHint>
          </div>
          <div>
            <Label htmlFor="svc-icon">{t("icon")}</Label>
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="grid h-11 w-11 place-items-center rounded-full bg-primary/15 text-primary">
                <CmsIcon name={icon} />
              </span>
              <Select id="svc-icon" value={icon} onChange={(e) => setIcon(e.target.value)} dir="ltr">
                {ICONS.map((i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <Label>{t("visible")}</Label>
            <div className="flex h-11 items-center">
              <Switch checked={visible} onChange={setVisible} label={t("visible")} />
            </div>
          </div>
        </div>
        <MediaSlot label={t("serviceImage")} mediaId={mediaId} onChange={setMediaId} />
        <LocaleFields label={t("fields.title")} values={title} onChange={(l, v) => setTitle((x) => ({ ...x, [l]: v }))} maxLength={120} />
        <LocaleFields label={t("fields.summary")} values={summary} multiline rows={3} onChange={(l, v) => setSummary((x) => ({ ...x, [l]: v }))} maxLength={600} />
        <LocaleFields label={t("fields.body")} values={body} multiline rows={7} onChange={(l, v) => setBody((x) => ({ ...x, [l]: v }))} maxLength={8000} />
        <p className="text-xs text-muted">{t("bodyHelp")}</p>
        <FieldError>{save.error ? message((save.error as { details?: { message: string }[] }).details?.[0]?.message ?? save.error) : null}</FieldError>
      </div>
    </Dialog>
  );
}

export default function ServicesEditor() {
  const t = useTranslations("cms");
  const doc = useCmsDocument();
  if (doc.isPending) return <LoadingBlock rows={4} />;
  if (doc.isError) return <ErrorState error={doc.error} onRetry={() => doc.refetch()} />;
  return (
    <CollectionEditor
      collection="services"
      title={t("tabs.services")}
      intro={t("servicesIntro")}
      items={doc.data.services}
      label={(s) => s.translations.fa?.title || s.translations.en?.title || s.slug}
      sublabel={(s) => `/services/${s.slug}`}
      missing={(s) => missingCount(Object.fromEntries(LOCALES.map((l) => [l, s.translations[l]?.title ?? ""])))}
      renderForm={(item, close) => <ServiceForm item={item} close={close} />}
    />
  );
}
