import { Workbook, type Worksheet } from "exceljs";
import { reportLabels, type Cell, type CellKind, type ReportDocument } from "@arya-hms/shared";

const FORMATS: Record<CellKind, string | undefined> = { money: "#,##0.00", count: "#,##0", percent: "0.0%", text: undefined };

const value = (v: Cell, kind: CellKind): string | number | null => {
  if (v === null || v === undefined || v === "") return null;
  if (kind === "money") return Number(v);
  if (kind === "percent") return Number(v) / 100;
  return v;
};

/** Excel sheet names: at most 31 characters, none of : \ / ? * [ ], and unique in the workbook. */
function sheetName(wb: Workbook, title: string): string {
  const base = title.replace(/[:\\/?*[\]]/g, " ").slice(0, 28).trim() || "Sheet";
  let name = base;
  for (let i = 2; wb.getWorksheet(name); i += 1) name = `${base} ${i}`;
  return name;
}

/** Same document as on screen, one sheet per table, right-to-left sheets for Dari and Pashto. */
export async function reportToXlsx(doc: ReportDocument): Promise<Buffer> {
  const L = reportLabels(doc.locale);
  const rtl = doc.locale !== "en";
  const wb = new Workbook();
  wb.creator = doc.generatedBy;
  wb.created = new Date(doc.generatedAt);
  wb.title = doc.title;

  const header = (ws: Worksheet) => {
    ws.addRow([doc.title]).font = { bold: true, size: 15 };
    ws.addRow([doc.clinicName]);
    ws.addRow([`${L.meta.period}: ${doc.period}`]);
    ws.addRow([`${L.meta.generated}: ${new Date(doc.generatedAt).toISOString().slice(0, 16).replace("T", " ")} UTC · ${L.meta.by}: ${doc.generatedBy} · ${L.meta.currency}: ${doc.currency}`]);
    ws.addRow([]);
  };

  const summary = wb.addWorksheet(sheetName(wb, doc.title), { views: [{ rightToLeft: rtl }] });
  header(summary);
  for (const k of doc.kpis) {
    const row = summary.addRow([k.label, value(k.value, k.kind)]);
    row.getCell(1).font = { bold: true };
    const fmt = FORMATS[k.kind];
    if (fmt) row.getCell(2).numFmt = fmt;
  }
  if (!doc.kpis.length) summary.addRow([L.meta.noData]);
  summary.getColumn(1).width = 34;
  summary.getColumn(2).width = 20;

  for (const t of doc.tables) {
    const ws = wb.addWorksheet(sheetName(wb, t.title), { views: [{ rightToLeft: rtl, state: "frozen", ySplit: 7 }] });
    header(ws);
    ws.addRow([t.title]).font = { bold: true, size: 12 };
    const head = ws.addRow(t.columns.map((c) => c.label));
    head.font = { bold: true };
    head.eachCell((c) => {
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EAF6" } };
      c.border = { bottom: { style: "thin" } };
    });
    for (const r of t.rows) ws.addRow(t.columns.map((c) => value(r[c.key] ?? null, c.kind)));
    if (t.totals) {
      const tr = ws.addRow(t.columns.map((c) => value(t.totals?.[c.key] ?? null, c.kind)));
      tr.font = { bold: true };
      tr.eachCell((c) => (c.border = { top: { style: "thin" } }));
    }
    if (!t.rows.length) ws.addRow([L.meta.noData]);
    if (t.note) ws.addRow([t.note]).font = { italic: true };
    t.columns.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      const fmt = FORMATS[c.kind];
      if (fmt) col.numFmt = fmt;
      const longest = Math.max(c.label.length, ...t.rows.slice(0, 200).map((r) => String(r[c.key] ?? "").length));
      col.width = Math.min(48, Math.max(10, longest + 4));
    });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
