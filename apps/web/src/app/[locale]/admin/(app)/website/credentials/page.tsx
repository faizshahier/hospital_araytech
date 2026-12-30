"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { LOCALES, type CmsCredential, type CredentialInput } from "@arya-hms/shared";
import { useCmsDocument, useSaveItem } from "@/lib/api/cms";
import { useRuntimeMessage } from "@/lib/use-message";
import { CollectionEditor } from "@/components/admin/cms/collection-editor";
import { Button } from "@/components/admin/ui/button";
import { Dialog } from "@/components/admin/ui/dialog";
import { FieldError, FieldHint, Input, Label, Select, Switch } from "@/components/admin/ui/field";
import { LocaleFields, missingCount } from "@/components/admin/ui/locale-fields";
import { ErrorState, LoadingBlock } from "@/components/admin/ui/states";
import { useToast } from "@/components/admin/ui/toast";

function CredentialForm({ item, close }: { item: CmsCredential | null; close: () => void }) {
  const t = useTranslations("cms");
  const message = useRuntimeMessage();
  const toast = useToast();
  const save = useSaveItem("credentials");
  const [kind, setKind] = useState<CredentialInput["kind"]>(item?.kind ?? "qualification");
  const [code, setCode] = useState(item?.code ?? "");
  const [visible, setVisible] = useState(item?.isVisible ?? true);
  const [title, setTitle] = useState(() => Object.fromEntries(LOCALES.map((l) => [l, item?.translations[l]?.title ?? ""])));

  const submit = async () => {
    const body: CredentialInput = {
      kind,
      code: code.trim(),
      isVisible: visible,
      translations: Object.fromEntries(LOCALES.filter((l) => title[l]).map((l) => [l, { title: title[l] ?? "" }])),
    };
    try {
      await save.mutateAsync({ id: item?.id ?? null, body });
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
      size="lg"
      title={item ? t("editCredential") : t("addCredential")}
      footer={
        <>
          <Button onClick={close}>{t("cancel")}</Button>
          <Button variant="primary" onClick={submit} loading={save.isPending} disabled={!code.trim()}>
            {t("saveDraft")}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto]">
          <div>
            <Label htmlFor="cr-kind">{t("kind")}</Label>
            <Select id="cr-kind" value={kind} onChange={(e) => setKind(e.target.value as CredentialInput["kind"])}>
              <option value="qualification">{t("qualification")}</option>
              <option value="membership">{t("membership")}</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="cr-code" required>
              {t("code")}
            </Label>
            <Input id="cr-code" dir="ltr" maxLength={20} value={code} onChange={(e) => setCode(e.target.value)} aria-describedby="cr-code-hint" />
            <FieldHint id="cr-code-hint">{t("codeHelp")}</FieldHint>
          </div>
          <div>
            <Label>{t("visible")}</Label>
            <div className="flex h-11 items-center">
              <Switch checked={visible} onChange={setVisible} label={t("visible")} />
            </div>
          </div>
        </div>
        <LocaleFields label={t("fields.title")} values={title} onChange={(l, v) => setTitle((x) => ({ ...x, [l]: v }))} maxLength={200} />
        <FieldError>{save.error ? message((save.error as { details?: { message: string }[] }).details?.[0]?.message ?? save.error) : null}</FieldError>
      </div>
    </Dialog>
  );
}

export default function CredentialsEditor() {
  const t = useTranslations("cms");
  const doc = useCmsDocument();
  if (doc.isPending) return <LoadingBlock rows={4} />;
  if (doc.isError) return <ErrorState error={doc.error} onRetry={() => doc.refetch()} />;
  return (
    <CollectionEditor
      collection="credentials"
      title={t("tabs.credentials")}
      intro={t("credentialsIntro")}
      items={doc.data.credentials}
      label={(c) => `${c.code} — ${c.translations.fa?.title || c.translations.en?.title || ""}`}
      sublabel={(c) => t(c.kind)}
      missing={(c) => missingCount(Object.fromEntries(LOCALES.map((l) => [l, c.translations[l]?.title ?? ""])))}
      renderForm={(item, close) => <CredentialForm item={item} close={close} />}
    />
  );
}
