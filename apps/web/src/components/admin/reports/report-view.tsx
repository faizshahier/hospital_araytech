"use client";

import { formatDigits, formatMoney, reportLabels, type Cell, type CellKind, type DigitStyle, type ReportDocument } from "@arya-hms/shared";
import { Chart } from "../charts/chart";

export function formatCell(v: Cell, kind: CellKind, doc: Pick<ReportDocument, "locale">, digits: DigitStyle): string {
  if (v === null || v === undefined || v === "") return "";
  if (kind === "money") return formatMoney(String(v), doc.locale, { digits, withCurrency: false });
  if (kind === "count") return formatDigits(new Intl.NumberFormat("en-US").format(Number(v)), digits);
  if (kind === "percent") return formatDigits(`${Number(v).toFixed(1)}%`, digits);
  return String(v);
}

/**
 * Renders a report document. The same component draws it on the Reports screen and on the print page the
 * PDF is made from, so screen, print and PDF always match.
 */
export function ReportView({ doc, digits, print = false }: { doc: ReportDocument; digits: DigitStyle; print?: boolean }) {
  const L = reportLabels(doc.locale);
  const rtl = doc.locale !== "en";
  const fmt = (v: Cell, kind: CellKind) => formatCell(v, kind, doc, digits);
  const card = print ? "rounded-lg border border-black/15 p-3" : "glass-subtle rounded-2xl p-4";

  return (
    <div className="space-y-5">
      <header className={print ? "border-b-2 border-black pb-3" : ""}>
        <p className="text-sm text-muted">{doc.clinicName}</p>
        <h2 className="text-xl font-semibold">{doc.title}</h2>
        <p className="mt-1 text-sm text-muted">
          {L.meta.period}: {doc.period} · {L.meta.currency}: {doc.currency}
        </p>
        <p className="text-xs text-muted">
          {L.meta.generated}: {new Date(doc.generatedAt).toLocaleString(doc.locale === "en" ? "en-GB" : doc.locale === "fa" ? "fa-AF" : "ps-AF", { timeZone: "Asia/Kabul", numberingSystem: digits === "persian" ? "arabext" : "latn" })} · {L.meta.by}: {doc.generatedBy}
        </p>
      </header>

      {doc.kpis.length ? (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 print:grid-cols-4">
          {doc.kpis.map((k) => (
            <div key={k.id} className={`${card} break-inside-avoid`}>
              <dt className="text-xs text-muted">{k.label}</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums">{fmt(k.value, k.kind)}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {doc.charts.map((c) => {
        const t = doc.tables.find((x) => x.id === c.tableId);
        if (!t || !t.rows.length) return null;
        const kindOf = (key: string) => t.columns.find((col) => col.key === key)?.kind ?? "count";
        const isMoney = c.series.some((s) => kindOf(s) === "money");
        return (
          <section key={c.id} className={`${card} break-inside-avoid`}>
            <h3 className="mb-2 font-semibold">{c.title}</h3>
            <Chart
              title={c.title}
              kind={c.kind}
              rtl={rtl}
              xLabel={t.columns.find((col) => col.key === c.x)?.label ?? ""}
              series={c.series.map((s) => ({ key: s, label: t.columns.find((col) => col.key === s)?.label ?? s }))}
              points={t.rows.map((r) => ({ x: String(r[c.x] ?? ""), values: Object.fromEntries(c.series.map((s) => [s, Number(r[s] ?? 0)])) }))}
              format={(n) => (isMoney ? formatMoney(n.toFixed(2), doc.locale, { digits, withCurrency: false }).replace(/[.٫]00$/, "") : formatDigits(String(n), digits))}
            />
          </section>
        );
      })}

      {doc.tables.map((t) => (
        <section key={t.id} className={`${card} ${print ? "" : ""}`}>
          <h3 className="mb-2 font-semibold">{t.title}</h3>
          {!t.rows.length ? (
            <p className="text-sm text-muted">{L.meta.noData}</p>
          ) : (
            // Focusable when it scrolls, so keyboard users can scroll the table too.
            <div className={print ? "" : "max-h-[28rem] overflow-auto"} tabIndex={print ? undefined : 0} role={print ? undefined : "region"} aria-label={print ? undefined : t.title}>
              <table className="w-full text-sm">
                <thead className={`text-xs text-muted ${print ? "" : "sticky top-0 bg-surface"}`}>
                  <tr>
                    {t.columns.map((c) => (
                      <th key={c.key} className={`py-1.5 pe-3 font-medium ${c.kind === "text" ? "text-start" : "text-end"}`}>
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {t.rows.map((r, i) => (
                    <tr key={i} className="break-inside-avoid">
                      {t.columns.map((c) => (
                        <td key={c.key} className={`py-1.5 pe-3 ${c.kind === "text" ? "text-start" : "text-end tabular-nums"}`} dir={c.kind === "text" ? "auto" : undefined}>
                          {fmt(r[c.key] ?? null, c.kind)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                {t.totals ? (
                  <tfoot className="border-t-2 border-border font-semibold">
                    <tr>
                      {t.columns.map((c) => (
                        <td key={c.key} className={`py-1.5 pe-3 ${c.kind === "text" ? "text-start" : "text-end tabular-nums"}`}>
                          {fmt(t.totals?.[c.key] ?? null, c.kind)}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                ) : null}
              </table>
            </div>
          )}
          {t.note ? <p className="mt-2 text-xs text-muted">{t.note}</p> : null}
        </section>
      ))}
    </div>
  );
}
