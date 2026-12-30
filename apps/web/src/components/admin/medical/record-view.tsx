"use client";

import { useTranslations } from "next-intl";
import type { MedicalRecordView } from "@arya-hms/shared";
import { Badge } from "../ui/badge";

/** Read-only view of a clinical record. */
export function RecordView({ r }: { r: MedicalRecordView }) {
  const t = useTranslations("medical");
  return (
    <div className="space-y-3 text-sm">
      {r.summary ? <p className="whitespace-pre-wrap" dir="auto">{r.summary}</p> : null}
      {r.diagnoses.length ? (
        <div>
          <h4 className="mb-1 text-xs font-semibold text-muted">{t("diagnoses")}</h4>
          <ul className="space-y-1">
            {r.diagnoses.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-2">
                <span dir="auto">{d.description}</span>
                {d.icdCode ? (
                  <span dir="ltr" className="font-mono text-xs text-muted">
                    {d.icdCode}
                  </span>
                ) : null}
                <Badge tone={d.isProvisional ? "warning" : "success"}>{d.isProvisional ? t("provisional") : t("confirmed")}</Badge>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {r.treatments.length ? (
        <div>
          <h4 className="mb-1 text-xs font-semibold text-muted">{t("treatments")}</h4>
          <ul className="space-y-1">
            {r.treatments.map((x) => (
              <li key={x.id} dir="auto">
                <b>{x.kind}</b>
                {x.notes ? <span className="text-muted"> — {x.notes}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
