"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { LOCALES, type CmsFaq, type FaqInput } from "@arya-hms/shared";
import { useCmsDocument, useSaveItem } from "@/lib/api/cms";
import { useRuntimeMessage } from "@/lib/use-message";
import { CollectionEditor } from "@/components/admin/cms/collection-editor";
import { Button } from "@/components/admin/ui/button";
import { Dialog } from "@/components/admin/ui/dialog";
import { FieldError, Label, Switch } from "@/components/admin/ui/field";
import { LocaleFields, missingCount } from "@/components/admin/ui/locale-fields";
import { ErrorState, LoadingBlock } from "@/components/admin/ui/states";
import { useToast } from "@/components/admin/ui/toast";

function FaqForm({ item, close }: { item: CmsFaq | null; close: () => void }) {
  const t = useTranslations("cms");
  const message = useRuntimeMessage();
  const toast = useToast();
  const save = useSaveItem("faqs");
  const [visible, setVisible] = useState(item?.isVisible ?? true);
  const [question, setQuestion] = useState(() => Object.fromEntries(LOCALES.map((l) => [l, item?.translations[l]?.question ?? ""])));
  const [answer, setAnswer] = useState(() => Object.fromEntries(LOCALES.map((l) => [l, item?.translations[l]?.answer ?? ""])));

  const submit = async () => {
    const body: FaqInput = {
      isVisible: visible,
      translations: Object.fromEntries(
        LOCALES.filter((l) => question[l] || answer[l]).map((l) => [l, { question: question[l] ?? "", answer: answer[l] ?? "" }]),
      ),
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
      size="xl"
      title={item ? t("editFaq") : t("addFaq")}
      footer={
        <>
          <Button onClick={close}>{t("cancel")}</Button>
          <Button variant="primary" onClick={submit} loading={save.isPending} disabled={!question.fa}>
            {t("saveDraft")}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <Label className="!mb-0">{t("visible")}</Label>
          <Switch checked={visible} onChange={setVisible} label={t("visible")} />
        </div>
        <LocaleFields label={t("question")} values={question} onChange={(l, v) => setQuestion((x) => ({ ...x, [l]: v }))} maxLength={300} />
        <LocaleFields label={t("answer")} values={answer} multiline rows={5} onChange={(l, v) => setAnswer((x) => ({ ...x, [l]: v }))} maxLength={3000} />
        <FieldError>{save.error ? message(save.error) : null}</FieldError>
      </div>
    </Dialog>
  );
}

export default function FaqEditor() {
  const t = useTranslations("cms");
  const doc = useCmsDocument();
  if (doc.isPending) return <LoadingBlock rows={4} />;
  if (doc.isError) return <ErrorState error={doc.error} onRetry={() => doc.refetch()} />;
  return (
    <CollectionEditor
      collection="faqs"
      title={t("tabs.faq")}
      intro={t("faqIntro")}
      items={doc.data.faqs}
      label={(f) => f.translations.fa?.question || f.translations.en?.question || "—"}
      missing={(f) =>
        missingCount(Object.fromEntries(LOCALES.map((l) => [l, f.translations[l]?.question ?? ""]))) +
        missingCount(Object.fromEntries(LOCALES.map((l) => [l, f.translations[l]?.answer ?? ""])))
      }
      renderForm={(item, close) => <FaqForm item={item} close={close} />}
    />
  );
}
