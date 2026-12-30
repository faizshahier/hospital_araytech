"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { FaRotateLeft } from "react-icons/fa6";
import type { ExpenseView } from "@arya-hms/shared";
import { useReverseExpense } from "@/lib/api/billing";
import { Button, IconButton } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { FieldError, Label, Textarea } from "../ui/field";
import { useToast } from "../ui/toast";
import { useFieldErrors } from "../clinic/use-field-errors";

export function ExpenseReverse({ expense }: { expense: ExpenseView }) {
  const t = useTranslations("billing");
  const toast = useToast();
  const reverse = useReverseExpense();
  const fe = useFieldErrors();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <>
      <IconButton label={`${t("reverseExpense")}: ${expense.description}`} onClick={() => setOpen(true)}>
        <FaRotateLeft aria-hidden="true" />
      </IconButton>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t("reverseExpense")}
        description={expense.description}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>{t("cancel")}</Button>
            <Button
              variant="danger"
              loading={reverse.isPending}
              onClick={async () => {
                fe.clear();
                try {
                  await reverse.mutateAsync({ id: expense.id, reason });
                  toast("success", t("expenseReversed"));
                  setOpen(false);
                } catch (err) {
                  fe.take(err);
                }
              }}
            >
              {t("reverseExpense")}
            </Button>
          </>
        }
      >
        <p className="mb-4 text-sm text-muted">{t("reverseHelp")}</p>
        <Label htmlFor={`exr-${expense.id}`} required>
          {t("reason")}
        </Label>
        <Textarea id={`exr-${expense.id}`} data-autofocus rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        <FieldError>{fe.errors.reason ?? fe.formError}</FieldError>
      </Dialog>
    </>
  );
}
