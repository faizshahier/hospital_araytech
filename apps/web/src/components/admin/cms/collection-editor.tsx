"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { FaArrowDown, FaArrowUp, FaPen, FaPlus, FaTrashCan } from "react-icons/fa6";
import { useDeleteItem, useReorderItems } from "@/lib/api/cms";
import { useRuntimeMessage } from "@/lib/use-message";
import { Badge } from "../ui/badge";
import { Button, IconButton } from "../ui/button";
import { Card, PageHeader } from "../ui/card";
import { Dialog } from "../ui/dialog";
import { EmptyState } from "../ui/states";
import { useToast } from "../ui/toast";

interface Item {
  id: string;
  sortOrder: number;
  isVisible: boolean;
}

/**
 * List screen shared by services, FAQ and credentials: reorder (buttons, keyboard friendly), edit, delete,
 * add. The edit form is passed in.
 */
export function CollectionEditor<T extends Item>({
  collection,
  title,
  intro,
  items,
  label,
  sublabel,
  missing,
  renderForm,
}: {
  collection: "services" | "faqs" | "credentials";
  title: string;
  intro: string;
  items: T[];
  label: (item: T) => string;
  sublabel?: (item: T) => string;
  missing: (item: T) => number;
  renderForm: (item: T | null, close: () => void) => React.ReactNode;
}) {
  const t = useTranslations("cms");
  const message = useRuntimeMessage();
  const toast = useToast();
  const reorder = useReorderItems(collection);
  const remove = useDeleteItem(collection);
  const [editing, setEditing] = useState<T | "new" | null>(null);
  const [deleting, setDeleting] = useState<T | null>(null);
  const sorted = [...items].sort((a, b) => a.sortOrder - b.sortOrder);

  const move = (i: number, dir: -1 | 1) => {
    const ids = sorted.map((x) => x.id);
    const j = i + dir;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    reorder.mutate(ids, { onError: (err) => toast("error", message(err)) });
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await remove.mutateAsync(deleting.id);
      toast("success", t("deleted"));
      setDeleting(null);
    } catch (err) {
      toast("error", message(err));
    }
  };

  return (
    <>
      <PageHeader
        title={title}
        description={intro}
        actions={
          <Button variant="primary" icon={<FaPlus aria-hidden="true" />} onClick={() => setEditing("new")}>
            {t("add")}
          </Button>
        }
      />
      {sorted.length === 0 ? (
        <Card>
          <EmptyState title={t("emptyList")} action={<Button onClick={() => setEditing("new")}>{t("add")}</Button>} />
        </Card>
      ) : (
        <ul className="space-y-3">
          {sorted.map((item, i) => {
            const miss = missing(item);
            return (
              <Card as="li" key={item.id} className="flex flex-wrap items-center gap-3 !py-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{label(item)}</p>
                  {sublabel ? (
                    <p className="truncate text-sm text-muted" dir="auto">
                      {sublabel(item)}
                    </p>
                  ) : null}
                </div>
                {!item.isVisible ? <Badge>{t("hidden")}</Badge> : null}
                {miss ? <Badge tone="warning">{t("missingCount", { count: miss })}</Badge> : null}
                <IconButton label={`${t("moveUp")}: ${label(item)}`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <FaArrowUp aria-hidden="true" />
                </IconButton>
                <IconButton label={`${t("moveDown")}: ${label(item)}`} disabled={i === sorted.length - 1} onClick={() => move(i, 1)}>
                  <FaArrowDown aria-hidden="true" />
                </IconButton>
                <IconButton label={`${t("edit")}: ${label(item)}`} onClick={() => setEditing(item)}>
                  <FaPen aria-hidden="true" />
                </IconButton>
                <IconButton label={`${t("delete")}: ${label(item)}`} onClick={() => setDeleting(item)} className="hover:!text-danger">
                  <FaTrashCan aria-hidden="true" />
                </IconButton>
              </Card>
            );
          })}
        </ul>
      )}

      {editing ? renderForm(editing === "new" ? null : editing, () => setEditing(null)) : null}

      <Dialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={t("deleteTitle")}
        description={deleting ? label(deleting) : undefined}
        footer={
          <>
            <Button onClick={() => setDeleting(null)}>{t("cancel")}</Button>
            <Button variant="danger" onClick={confirmDelete} loading={remove.isPending}>
              {t("delete")}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">{t("deleteHelp")}</p>
      </Dialog>
    </>
  );
}
