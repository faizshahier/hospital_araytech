"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import type { Locale } from "@arya-hms/shared";
import { useCreateExpense, useExpenseCategories, usePaymentMethods } from "@/lib/api/billing";
import { kabulDate } from "@/lib/format";
import { CalendarPicker } from "@/components/site/calendar-picker";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { FieldError, Input, Label, Select } from "../ui/field";
import { useToast } from "../ui/toast";
import { useFieldErrors } from "../clinic/use-field-errors";
import { MoneyInput } from "./money";

function ExpenseBody({ onClose }: { onClose: () => void }) {
  const t = useTranslations("billing");
  const locale = useLocale() as Locale;
  const toast = useToast();
  const categories = useExpenseCategories();
  const methods = usePaymentMethods();
  const create = useCreateExpense();
  const fe = useFieldErrors();
  const today = kabulDate(new Date());
  const [v, setV] = useState({ categoryId: "", paymentMethodId: "", amount: "", spentOn: today, description: "", vendor: "" });
  const set = (patch: Partial<typeof v>) => setV((x) => ({ ...x, ...patch }));
  const categoryId = v.categoryId || categories.data?.[0]?.id || "";

  return (
    <Dialog
      open
      onClose={onClose}
      title={t("newExpense")}
      description={t("newExpenseHelp")}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button
            variant="primary"
            loading={create.isPending}
            onClick={async () => {
              fe.clear();
              try {
                await create.mutateAsync({ ...v, categoryId, paymentMethodId: v.paymentMethodId || null });
                toast("success", t("expenseRecorded"));
                onClose();
              } catch (err) {
                fe.take(err);
              }
            }}
          >
            {t("save")}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="ex-cat" required>
            {t("category")}
          </Label>
          <Select id="ex-cat" value={categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name[locale] ?? c.name.en ?? c.key}
              </option>
            ))}
          </Select>
          <FieldError>{fe.errors.categoryId}</FieldError>
        </div>
        <div>
          <Label htmlFor="ex-amount" required>
            {t("amount")}
          </Label>
          <MoneyInput id="ex-amount" data-autofocus value={v.amount} onChange={(e) => set({ amount: e.target.value })} aria-invalid={!!fe.errors.amount || undefined} />
          <FieldError>{fe.errors.amount}</FieldError>
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="ex-desc" required>
            {t("description")}
          </Label>
          <Input id="ex-desc" dir="auto" maxLength={300} value={v.description} onChange={(e) => set({ description: e.target.value })} aria-invalid={!!fe.errors.description || undefined} />
          <FieldError>{fe.errors.description}</FieldError>
        </div>
        <div>
          <Label htmlFor="ex-date">{t("date")}</Label>
          <CalendarPicker id="ex-date" value={v.spentOn} onChange={(d) => set({ spentOn: d || today })} maxDaysAhead={0} minDaysBack={365} invalid={!!fe.errors.spentOn} />
          <FieldError>{fe.errors.spentOn}</FieldError>
        </div>
        <div>
          <Label htmlFor="ex-method">{t("method")}</Label>
          <Select id="ex-method" value={v.paymentMethodId} onChange={(e) => set({ paymentMethodId: e.target.value })}>
            <option value="">—</option>
            {(methods.data ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name[locale] ?? m.name.en ?? m.printLabel}
              </option>
            ))}
          </Select>
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="ex-vendor">{t("vendor")}</Label>
          <Input id="ex-vendor" dir="auto" maxLength={120} value={v.vendor} onChange={(e) => set({ vendor: e.target.value })} />
        </div>
      </div>
      <FieldError>{fe.formError}</FieldError>
    </Dialog>
  );
}

export function ExpenseDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <ExpenseBody onClose={onClose} /> : null;
}
