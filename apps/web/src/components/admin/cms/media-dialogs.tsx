"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { FaCheck, FaCloudArrowUp, FaImage, FaTriangleExclamation } from "react-icons/fa6";
import type { CmsMedia, CropInput, LocalizedText } from "@arya-hms/shared";
import { useMediaLibrary, useUpdateMedia, useUploadMedia } from "@/lib/api/cms";
import { useRuntimeMessage } from "@/lib/use-message";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { LoadingBlock, ErrorState, EmptyState } from "../ui/states";
import { LocaleFields, missingCount } from "../ui/locale-fields";
import { useToast } from "../ui/toast";
import { CropArea } from "./crop-area";

const ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_BYTES = 10 * 1024 * 1024;

/** Upload: choose a file, crop it, write the alt text in three languages. */
export function UploadDialog({ open, onClose, onUploaded }: { open: boolean; onClose: () => void; onUploaded?: (m: CmsMedia) => void }) {
  const t = useTranslations("cms");
  const message = useRuntimeMessage();
  const toast = useToast();
  const upload = useUploadMedia();
  const [file, setFile] = useState<File | null>(null);
  const [crop, setCrop] = useState<CropInput | null>(null);
  const [alt, setAlt] = useState<LocalizedText>({});
  const [localError, setLocalError] = useState<string | null>(null);
  const src = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => (src ? URL.revokeObjectURL(src) : undefined), [src]);

  const reset = () => {
    setFile(null);
    setCrop(null);
    setAlt({});
    setLocalError(null);
    upload.reset();
  };
  const close = () => {
    reset();
    onClose();
  };

  const pick = (f: File | undefined) => {
    setLocalError(null);
    if (!f) return;
    if (!ACCEPT.split(",").includes(f.type)) return setLocalError(t("fileTypeHint"));
    if (f.size > MAX_BYTES) return setLocalError(t("fileSizeHint"));
    setFile(f);
  };

  const submit = async () => {
    if (!file) return;
    try {
      const media = await upload.mutateAsync({ file, altText: alt, crop });
      toast("success", t("uploaded"));
      onUploaded?.(media);
      close();
    } catch {
      /* shown below */
    }
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      size="lg"
      title={t("uploadTitle")}
      description={t("uploadHelp")}
      footer={
        <>
          <Button onClick={close}>{t("cancel")}</Button>
          <Button variant="primary" onClick={submit} disabled={!file} loading={upload.isPending} icon={<FaCloudArrowUp aria-hidden="true" />}>
            {t("upload")}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {!file ? (
          <label
            className="flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-border px-6 py-12 text-center hover:border-primary"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              pick(e.dataTransfer.files[0]);
            }}
          >
            <FaImage aria-hidden="true" className="text-4xl text-primary" />
            <span className="font-medium">{t("chooseFile")}</span>
            <span className="text-sm text-muted">{t("fileTypeHint")}</span>
            <input type="file" accept={ACCEPT} className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
        ) : (
          <CropArea src={src!} onCrop={setCrop} />
        )}
        {localError ? (
          <p role="alert" className="text-sm text-danger">
            {localError}
          </p>
        ) : null}
        <LocaleFields label={t("altText")} values={alt} onChange={(l, v) => setAlt((a) => ({ ...a, [l]: v }))} maxLength={300} />
        <p className="text-xs text-muted">{t("altTextHelp")}</p>
        {upload.error ? (
          <p role="alert" className="rounded-xl bg-danger-surface px-4 py-3 text-sm text-danger">
            {message((upload.error as { details?: { message: string }[] }).details?.[0]?.message ?? upload.error)}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

/** Edit alt text or re-crop an existing image (re-crops start from the stored original). */
export function EditMediaDialog({ media, onClose, onDelete }: { media: CmsMedia | null; onClose: () => void; onDelete?: (m: CmsMedia) => void }) {
  // A new form per image, so its fields start from that image.
  return media ? <EditMediaForm key={media.id} media={media} onClose={onClose} onDelete={onDelete} /> : null;
}

function EditMediaForm({ media, onClose, onDelete }: { media: CmsMedia; onClose: () => void; onDelete?: (m: CmsMedia) => void }) {
  const t = useTranslations("cms");
  const message = useRuntimeMessage();
  const toast = useToast();
  const update = useUpdateMedia();
  const [alt, setAlt] = useState<LocalizedText>(media.altText ?? {});
  const [recrop, setRecrop] = useState(false);
  const [crop, setCrop] = useState<CropInput | null>(null);

  const save = async () => {
    try {
      await update.mutateAsync({ id: media.id, body: { altText: alt, ...(recrop && crop ? { crop } : {}) } });
      toast("success", t("saved"));
      onClose();
    } catch {
      /* shown below */
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t("editImage")}
      footer={
        <>
          {onDelete ? (
            <Button variant="danger" className="me-auto" onClick={() => onDelete(media)}>
              {t("deleteImage")}
            </Button>
          ) : null}
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button variant="primary" onClick={save} loading={update.isPending}>
            {t("save")}
          </Button>
        </>
      }
    >
      {(
        <div className="space-y-5">
          {recrop ? (
            <CropArea src={`/api/v1/cms/media/${media.id}/original`} onCrop={setCrop} />
          ) : (
            <div className="flex flex-wrap items-end gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- admin preview of an uploaded file */}
              <img src={media.thumbUrl} alt="" className="h-40 w-auto rounded-2xl object-cover" />
              <div className="text-sm text-muted">
                <p dir="ltr">
                  {media.width} × {media.height}px · {Math.round(media.sizeBytes / 1024)} KB · WebP
                </p>
                <Button size="sm" className="mt-2" onClick={() => setRecrop(true)}>
                  {t("recrop")}
                </Button>
              </div>
            </div>
          )}
          <LocaleFields label={t("altText")} values={alt} onChange={(l, v) => setAlt((a) => ({ ...a, [l]: v }))} maxLength={300} />
          {update.error ? (
            <p role="alert" className="rounded-xl bg-danger-surface px-4 py-3 text-sm text-danger">
              {message(update.error)}
            </p>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}

/** Grid of library images; used by the media page and the image picker. */
export function MediaGrid({ items, selectedId, onSelect, selectLabel }: { items: CmsMedia[]; selectedId?: string | null; onSelect: (m: CmsMedia) => void; selectLabel: (m: CmsMedia) => string }) {
  const t = useTranslations("cms");
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {items.map((m) => {
        const missing = missingCount(m.altText) > 0 || !m.altText.fa;
        const selected = m.id === selectedId;
        return (
          <li key={m.id}>
            <button
              type="button"
              onClick={() => onSelect(m)}
              aria-pressed={selected}
              aria-label={selectLabel(m)}
              className={`group relative block w-full overflow-hidden rounded-2xl border-2 text-start transition ${selected ? "border-primary" : "border-transparent hover:border-primary/40"}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- small admin thumbnails */}
              <img src={m.thumbUrl} alt="" loading="lazy" className="aspect-[4/3] w-full bg-foreground/5 object-cover" />
              <span className="block truncate px-2 py-1.5 text-xs">{m.altText.fa || m.altText.en || "—"}</span>
              {missing ? (
                <span className="absolute end-2 top-2 inline-flex items-center gap-1 rounded-full bg-amber-400/90 px-2 py-0.5 text-[10px] font-semibold text-navy">
                  <FaTriangleExclamation aria-hidden="true" /> {t("altMissing")}
                </span>
              ) : null}
              {selected ? (
                <span className="absolute start-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-primary text-primary-foreground">
                  <FaCheck aria-hidden="true" />
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Choose an image from the library (or upload a new one) for a page section, service or share image. */
export function MediaPicker({ open, onClose, onPick, currentId }: { open: boolean; onClose: () => void; onPick: (m: CmsMedia) => void; currentId?: string | null }) {
  const t = useTranslations("cms");
  const library = useMediaLibrary();
  const [uploading, setUploading] = useState(false);
  return (
    <>
      <Dialog
        open={open && !uploading}
        onClose={onClose}
        size="xl"
        title={t("chooseImage")}
        footer={
          <>
            <Button onClick={onClose}>{t("cancel")}</Button>
            <Button variant="primary" icon={<FaCloudArrowUp aria-hidden="true" />} onClick={() => setUploading(true)}>
              {t("uploadNew")}
            </Button>
          </>
        }
      >
        {library.isPending ? (
          <LoadingBlock rows={3} />
        ) : library.isError ? (
          <ErrorState error={library.error} onRetry={() => library.refetch()} />
        ) : library.data.length === 0 ? (
          <EmptyState title={t("noImages")} text={t("noImagesText")} />
        ) : (
          <MediaGrid
            items={library.data}
            selectedId={currentId}
            selectLabel={(m) => `${t("useImage")}: ${m.altText.fa || m.altText.en || m.id}`}
            onSelect={(m) => {
              onPick(m);
              onClose();
            }}
          />
        )}
      </Dialog>
      <UploadDialog
        open={uploading}
        onClose={() => setUploading(false)}
        onUploaded={(m) => {
          onPick(m);
          onClose();
        }}
      />
    </>
  );
}

/** A labelled image slot with choose / remove buttons. */
export function MediaSlot({ label, mediaId, onChange }: { label: string; mediaId: string | null | undefined; onChange: (id: string | null) => void }) {
  const t = useTranslations("cms");
  const library = useMediaLibrary();
  const [open, setOpen] = useState(false);
  const media = library.data?.find((m) => m.id === mediaId);
  return (
    <div className="glass-subtle flex items-center gap-4 rounded-2xl p-3">
      {media ? (
        // eslint-disable-next-line @next/next/no-img-element -- admin thumbnail
        <img src={media.thumbUrl} alt="" className="h-16 w-24 shrink-0 rounded-xl object-cover" />
      ) : (
        <span aria-hidden="true" className="grid h-16 w-24 shrink-0 place-items-center rounded-xl bg-foreground/10 text-muted">
          <FaImage />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{label}</p>
        <p className="truncate text-xs text-muted">{media ? media.altText.fa || media.altText.en : t("noImageChosen")}</p>
      </div>
      <Button size="sm" onClick={() => setOpen(true)}>
        {media ? t("change") : t("choose")}
      </Button>
      {mediaId ? (
        <Button size="sm" variant="ghost" onClick={() => onChange(null)}>
          {t("remove")}
        </Button>
      ) : null}
      <MediaPicker open={open} onClose={() => setOpen(false)} currentId={mediaId} onPick={(m) => onChange(m.id)} />
    </div>
  );
}
