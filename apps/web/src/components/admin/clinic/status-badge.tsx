"use client";

import { useTranslations } from "next-intl";
import type { AppointmentStatus } from "@arya-hms/shared";
import { Badge } from "../ui/badge";

const TONE: Record<AppointmentStatus, "neutral" | "success" | "warning" | "danger" | "info"> = {
  scheduled: "neutral",
  confirmed: "info",
  checked_in: "warning",
  completed: "success",
  cancelled: "danger",
  no_show: "danger",
};

/** Colour + text (never colour alone) for an appointment status. */
export function StatusBadge({ status }: { status: AppointmentStatus }) {
  const t = useTranslations("appointments");
  return <Badge tone={TONE[status]}>{t(`status.${status}`)}</Badge>;
}

/** Calendar block colours per status (also shown as text inside the block). */
export const STATUS_BLOCK: Record<AppointmentStatus, string> = {
  scheduled: "border-s-4 border-s-foreground/40 bg-surface/90",
  confirmed: "border-s-4 border-s-primary bg-primary/15",
  checked_in: "border-s-4 border-s-amber-500 bg-amber-400/20",
  completed: "border-s-4 border-s-success bg-success/15",
  cancelled: "border-s-4 border-s-danger bg-danger-surface opacity-70 line-through",
  no_show: "border-s-4 border-s-danger bg-danger-surface opacity-70",
};
