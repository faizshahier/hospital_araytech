"use client";

import { useLocale, useTranslations } from "next-intl";
import { FaUserDoctor } from "react-icons/fa6";
import type { DoctorAvailability, Locale } from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { digitsFor, minuteLabel } from "@/lib/format";
import { Badge } from "../ui/badge";

export function DoctorAvatar({ url, size = "md", className = "" }: { url: string | null; size?: "sm" | "md" | "lg"; className?: string }) {
  const box = size === "lg" ? "h-28 w-28 rounded-[28px] text-4xl" : size === "sm" ? "h-9 w-9 rounded-full text-base" : "h-16 w-16 rounded-[20px] text-2xl";
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden bg-[var(--tile-sky)] text-[#16175c] ${box} ${className}`}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- small admin thumbnail from the media library
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : (
        <FaUserDoctor aria-hidden="true" />
      )}
    </span>
  );
}

const TONE: Record<DoctorAvailability, "success" | "neutral" | "warning" | "danger"> = {
  available: "success",
  off_today: "neutral",
  on_leave: "warning",
  inactive: "danger",
};

export function AvailabilityBadge({ value }: { value: DoctorAvailability }) {
  const t = useTranslations("doctors.availability");
  return (
    <Badge tone={TONE[value]}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${value === "available" ? "bg-success" : "bg-current opacity-60"}`} />
      {t(value)}
    </Badge>
  );
}

/** "09:00–13:00, 14:00–17:00" in the user's digits. */
export function useHoursLabel() {
  const locale = useLocale() as Locale;
  const digits = digitsFor(useMe().data, locale);
  return (hours: { startMinute: number; endMinute: number }[]) => hours.map((h) => `${minuteLabel(h.startMinute, digits)}–${minuteLabel(h.endMinute, digits)}`).join(locale === "en" ? ", " : "، ");
}
