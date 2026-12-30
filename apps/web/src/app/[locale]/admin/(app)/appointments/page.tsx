"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { PERMISSIONS } from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { useRequests } from "@/lib/api/clinic";
import { kabulDate } from "@/lib/format";
import { AppointmentCalendar } from "@/components/admin/clinic/appointment-calendar";
import { RequestsInbox } from "@/components/admin/clinic/requests-inbox";
import { DoctorsToday } from "@/components/admin/clinic/doctors-today";
import { Badge } from "@/components/admin/ui/badge";
import { PageHeader } from "@/components/admin/ui/card";
import { Tabs } from "@/components/admin/ui/tabs";

type Tab = "calendar" | "requests" | "doctors";

export default function AppointmentsPage() {
  const t = useTranslations("appointments");
  const me = useMe();
  const perms = me.data?.permissions ?? [];
  const canRequests = perms.includes(PERMISSIONS.APPOINTMENTS_READ) || perms.includes(PERMISSIONS.APPOINTMENTS_CREATE);
  const pending = useRequests("pending");
  const [tab, setTab] = useState<Tab>("calendar");
  const [today] = useState(() => kabulDate(new Date()));
  const pendingCount = canRequests ? (pending.data?.length ?? 0) : 0;

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title={t("title")} description={t("intro")} />
      <div className="mb-5">
        <Tabs
          label={t("title")}
          value={tab}
          onChange={setTab}
          tabs={[
            { key: "calendar", label: t("tabs.calendar") },
            ...(canRequests
              ? [{ key: "requests" as const, label: t("tabs.requests"), badge: pendingCount ? <Badge tone="warning">{pendingCount}</Badge> : undefined }]
              : []),
            { key: "doctors", label: t("tabs.doctors") },
          ]}
        />
      </div>
      {tab === "calendar" ? <AppointmentCalendar todayDate={today} /> : null}
      {tab === "requests" ? <RequestsInbox /> : null}
      {tab === "doctors" ? <DoctorsToday /> : null}
    </div>
  );
}
