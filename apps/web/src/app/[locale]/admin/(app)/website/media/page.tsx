"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { FaCloudArrowUp } from "react-icons/fa6";
import type { CmsMedia } from "@arya-hms/shared";
import { ApiError } from "@/lib/api/client";
import { useDeleteMedia, useMediaLibrary } from "@/lib/api/cms";
import { useRuntimeMessage } from "@/lib/use-message";
import { EditMediaDialog, MediaGrid, UploadDialog } from "@/components/admin/cms/media-dialogs";
import { Button } from "@/components/admin/ui/button";
import { Card, PageHeader } from "@/components/admin/ui/card";
import { Dialog } from "@/components/admin/ui/dialog";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/admin/ui/states";
import { useToast } from "@/components/admin/ui/toast";

export default function MediaLibraryPage() {
  const t = useTranslations("cms");
  const message = useRuntimeMessage();
  const toast = useToast();
  const library = useMediaLibrary();
  const remove = useDeleteMedia();
  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useState<CmsMedia | null>(null);
  const [deleting, setDeleting] = useState<CmsMedia | null>(null);
  const [usedBy, setUsedBy] = useState<string[]>([]);

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await remove.mutateAsync(deleting.id);
      toast("success", t("deleted"));
      setDeleting(null);
    } catch (err) {
      const details = err instanceof ApiError ? (err.details as { usedBy?: string[] }[] | undefined) : undefined;
      if (details?.[0]?.usedBy) setUsedBy(details[0].usedBy);
      else toast("error", message(err));
    }
  };

  return (
    <>
      <PageHeader
        title={t("tabs.media")}
        description={t("mediaIntro")}
        actions={
          <Button variant="primary" icon={<FaCloudArrowUp aria-hidden="true" />} onClick={() => setUploading(true)}>
            {t("upload")}
          </Button>
        }
      />
      <Card>
        {library.isPending ? (
          <LoadingBlock rows={3} />
        ) : library.isError ? (
          <ErrorState error={library.error} onRetry={() => library.refetch()} />
        ) : library.data.length === 0 ? (
          <EmptyState title={t("noImages")} text={t("noImagesText")} action={<Button onClick={() => setUploading(true)}>{t("upload")}</Button>} />
        ) : (
          <MediaGrid items={library.data} onSelect={setEditing} selectLabel={(m) => `${t("editImage")}: ${m.altText.fa || m.altText.en || m.id}`} />
        )}
      </Card>

      <UploadDialog open={uploading} onClose={() => setUploading(false)} />
      <EditMediaDialog
        media={editing}
        onClose={() => setEditing(null)}
        onDelete={(m) => {
          setUsedBy([]);
          setDeleting(m);
          setEditing(null);
        }}
      />

      <Dialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={t("deleteImage")}
        footer={
          <>
            <Button onClick={() => setDeleting(null)}>{t("cancel")}</Button>
            <Button variant="danger" onClick={confirmDelete} loading={remove.isPending} disabled={usedBy.length > 0}>
              {t("delete")}
            </Button>
          </>
        }
      >
        {usedBy.length ? (
          <div role="alert" className="space-y-2 text-sm">
            <p className="text-danger">{t("imageInUse")}</p>
            <ul className="list-inside list-disc text-muted" dir="ltr">
              {usedBy.map((u) => (
                <li key={u}>{u}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-muted">{t("deleteImageHelp")}</p>
        )}
      </Dialog>
    </>
  );
}
