"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { FaArrowDown, FaArrowUp, FaArrowUpRightFromSquare, FaChevronDown } from "react-icons/fa6";
import { LOCALES, type CmsPage, type CmsSection, type UpdateSeoInput } from "@arya-hms/shared";
import { useCmsDocument, useReorderSections, useSaveSection, useSaveSeo } from "@/lib/api/cms";
import { useRuntimeMessage } from "@/lib/use-message";
import { ContentEditor, type Translations } from "@/components/admin/cms/content-editor";
import { MediaSlot } from "@/components/admin/cms/media-dialogs";
import { previewHref } from "@/components/admin/cms/website-frame";
import { Badge } from "@/components/admin/ui/badge";
import { Button, IconButton } from "@/components/admin/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/admin/ui/card";
import { Switch } from "@/components/admin/ui/field";
import { LocaleFields } from "@/components/admin/ui/locale-fields";
import { ErrorState, LoadingBlock } from "@/components/admin/ui/states";
import { Tabs } from "@/components/admin/ui/tabs";
import { useToast } from "@/components/admin/ui/toast";

/** Image slots each section type can show (others have none). */
const MEDIA_SLOTS: Record<string, string[]> = {
  hero: ["photo", "secondary"],
  about_intro: ["photo"],
  why_us: ["photo"],
  services_list: ["photo"],
  booking: ["photo"],
};

const PAGE_PATHS: Record<string, string> = { home: "/", about: "/about", services: "/services", contact: "/contact", _global: "/" };

function SectionEditor({ section, index, count, onMove }: { section: CmsSection; index: number; count: number; onMove: (dir: -1 | 1) => void }) {
  const t = useTranslations("cms");
  const message = useRuntimeMessage();
  const toast = useToast();
  const save = useSaveSection();
  const [open, setOpen] = useState(index === 0);
  const [draft, setDraft] = useState<Translations>(section.translations);
  const [media, setMedia] = useState<Record<string, string | null>>(() => ({ ...((section.data.media ?? {}) as Record<string, string>) }));
  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(section.translations) || JSON.stringify(media) !== JSON.stringify(section.data.media ?? {}),
    [draft, media, section],
  );
  const nameKey = `sectionNames.${section.key}` as "sectionNames.hero";
  const name = t.has(nameKey) ? t(nameKey) : section.key;
  const slots = MEDIA_SLOTS[section.type] ?? [];
  const bodyId = `section-${section.id}`;

  const persist = async (body: Parameters<typeof save.mutateAsync>[0]["body"]) => {
    try {
      await save.mutateAsync({ id: section.id, body });
      toast("success", t("savedDraft"));
    } catch (err) {
      toast("error", message(err));
    }
  };

  const cleanMedia = Object.fromEntries(Object.entries(media).filter(([, v]) => !!v));

  return (
    <Card as="article" className={section.isVisible ? "" : "opacity-75"}>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={bodyId}
          className="flex min-w-0 flex-1 items-center gap-3 text-start"
        >
          <FaChevronDown aria-hidden="true" className={`shrink-0 text-muted transition-transform ${open ? "" : "-rotate-90 rtl:rotate-90"}`} />
          <span className="min-w-0">
            <span className="block font-semibold">{name}</span>
            <span className="text-xs text-muted" dir="ltr">
              {section.type}
            </span>
          </span>
        </button>
        {dirty ? <Badge tone="warning">{t("unsaved")}</Badge> : null}
        {!section.isVisible ? <Badge>{t("hidden")}</Badge> : null}
        <label className="flex items-center gap-2 text-sm">
          {t("visible")}
          <Switch checked={section.isVisible} label={`${t("visible")}: ${name}`} onChange={(v) => persist({ isVisible: v })} />
        </label>
        <IconButton label={t("moveUp")} disabled={index === 0} onClick={() => onMove(-1)}>
          <FaArrowUp aria-hidden="true" />
        </IconButton>
        <IconButton label={t("moveDown")} disabled={index === count - 1} onClick={() => onMove(1)}>
          <FaArrowDown aria-hidden="true" />
        </IconButton>
      </div>

      {open ? (
        <div id={bodyId} className="mt-5 space-y-5">
          {slots.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {slots.map((slot) => (
                <MediaSlot
                  key={slot}
                  label={t(`slots.${slot}` as "slots.photo")}
                  mediaId={media[slot]}
                  onChange={(id) => setMedia((m) => ({ ...m, [slot]: id }))}
                />
              ))}
            </div>
          ) : null}
          <ContentEditor value={draft} onChange={setDraft} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              disabled={!dirty}
              onClick={() => {
                setDraft(section.translations);
                setMedia({ ...((section.data.media ?? {}) as Record<string, string>) });
              }}
            >
              {t("discard")}
            </Button>
            <Button
              variant="primary"
              disabled={!dirty}
              loading={save.isPending}
              onClick={() => persist({ translations: draft as never, data: { ...section.data, media: cleanMedia } })}
            >
              {t("saveDraft")}
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}

function SeoEditor({ page }: { page: CmsPage }) {
  const t = useTranslations("cms");
  const message = useRuntimeMessage();
  const toast = useToast();
  const save = useSaveSeo();
  const [titles, setTitles] = useState(() => Object.fromEntries(LOCALES.map((l) => [l, page.seo[l]?.title ?? ""])));
  const [descs, setDescs] = useState(() => Object.fromEntries(LOCALES.map((l) => [l, page.seo[l]?.description ?? ""])));
  const [image, setImage] = useState<string | null>(page.seo.fa?.shareImageId ?? page.seo.en?.shareImageId ?? null);

  const submit = async () => {
    const body = Object.fromEntries(
      LOCALES.map((l) => [l, { title: titles[l] ?? "", description: descs[l] ?? "", shareImageId: image }]),
    ) as UpdateSeoInput;
    try {
      await save.mutateAsync({ pageId: page.id, body });
      toast("success", t("savedDraft"));
    } catch (err) {
      toast("error", message(err));
    }
  };

  return (
    <Card aria-labelledby={`seo-${page.id}`}>
      <CardHeader id={`seo-${page.id}`} title={t("seo")} description={t("seoHelp")} />
      <div className="space-y-5">
        <LocaleFields label={t("seoTitle")} values={titles} onChange={(l, v) => setTitles((x) => ({ ...x, [l]: v }))} maxLength={120} />
        <LocaleFields label={t("seoDescription")} values={descs} multiline rows={3} onChange={(l, v) => setDescs((x) => ({ ...x, [l]: v }))} maxLength={320} />
        <MediaSlot label={t("shareImage")} mediaId={image} onChange={setImage} />
        <div className="flex justify-end">
          <Button variant="primary" onClick={submit} loading={save.isPending}>
            {t("saveDraft")}
          </Button>
        </div>
      </div>
    </Card>
  );
}

export default function PagesEditor() {
  const t = useTranslations("cms");
  const locale = useLocale();
  const doc = useCmsDocument();
  const reorder = useReorderSections();
  const [slug, setSlug] = useState("home");

  if (doc.isPending) return <LoadingBlock rows={5} />;
  if (doc.isError) return <ErrorState error={doc.error} onRetry={() => doc.refetch()} />;

  const pages = doc.data.pages;
  const page = pages.find((p) => p.slug === slug) ?? pages[0];
  if (!page) return null;
  const sections = [...page.sections].sort((a, b) => a.sortOrder - b.sortOrder);
  const move = (i: number, dir: -1 | 1) => {
    const ids = sections.map((s) => s.id);
    const j = i + dir;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    reorder.mutate({ pageId: page.id, ids });
  };
  const pageLabel = (s: string) => (t.has(`pageNames.${s}` as "pageNames.home") ? t(`pageNames.${s}` as "pageNames.home") : s);

  return (
    <>
      <PageHeader
        title={t("tabs.pages")}
        description={t("pagesIntro")}
        actions={
          <a
            href={previewHref(locale, PAGE_PATHS[page.slug] ?? "/")}
            target="_blank"
            rel="noopener"
            className="glass-subtle inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-medium hover:bg-foreground/10"
          >
            <FaArrowUpRightFromSquare aria-hidden="true" className="rtl:-scale-x-100" /> {t("previewPage")}
          </a>
        }
      />
      <div className="mb-5">
        <Tabs label={t("choosePage")} value={page.slug} onChange={setSlug} tabs={pages.map((p) => ({ key: p.slug, label: pageLabel(p.slug) }))} />
      </div>
      <div className="space-y-4">
        {sections.map((s, i) => (
          <SectionEditor key={s.id} section={s} index={i} count={sections.length} onMove={(d) => move(i, d)} />
        ))}
        {page.slug !== "_global" ? <SeoEditor key={`seo-${page.id}`} page={page} /> : null}
      </div>
    </>
  );
}
