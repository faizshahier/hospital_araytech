"use client";

import { useTranslations } from "next-intl";
import { medicineLabel, type PrescriptionView } from "@arya-hms/shared";

/** "5 days" — printed English duration. */
export const durationText = (value: number | null, unit: string | null) => (value && unit ? `${value} ${value === 1 ? unit.replace(/s$/, "") : unit}` : "");

/** Read-only table of prescription lines. */
export function PrescriptionLines({ p }: { p: PrescriptionView }) {
  const t = useTranslations("medical");
  if (!p.items.length) return <p className="text-sm text-muted">{t("noItems")}</p>;
  return (
    <div className="overflow-x-auto">
      <table dir="ltr" className="w-full min-w-[34rem] text-start text-sm">
        <thead className="text-xs text-muted">
          <tr>
            <th className="py-1.5 pe-3 text-start font-medium">Rx</th>
            <th className="py-1.5 pe-3 text-start font-medium">{t("frequency")}</th>
            <th className="py-1.5 pe-3 text-start font-medium">{t("duration")}</th>
            <th className="py-1.5 pe-3 text-start font-medium">{t("qty")}</th>
            <th className="py-1.5 pe-3 text-start font-medium">{t("route")}</th>
            <th className="py-1.5 text-start font-medium">{t("remarks")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {p.items.map((i) => (
            <tr key={i.id}>
              <td className="py-1.5 pe-3 font-medium">{medicineLabel(i.medicine)}</td>
              <td className="py-1.5 pe-3">{i.frequency}</td>
              <td className="py-1.5 pe-3">{durationText(i.durationValue, i.durationUnit)}</td>
              <td className="py-1.5 pe-3">{i.quantity ?? ""}</td>
              <td className="py-1.5 pe-3">{i.route}</td>
              <td className="py-1.5" dir="auto">
                {i.remarks ?? ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
