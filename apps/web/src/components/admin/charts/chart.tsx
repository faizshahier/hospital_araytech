"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

export interface ChartSeries {
  key: string;
  label: string;
}

export interface ChartPoint {
  x: string;
  values: Record<string, number>;
}

const SERIES_COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];
const PAD = { top: 12, right: 12, bottom: 28, left: 56 };

/** 0 and 3–4 round steps up to at least the max. */
function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => s >= raw) ?? raw;
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}

/**
 * Small SVG chart for the dashboard and reports: grouped bars or lines over one y-axis, at most three series
 * (validated colour slots). Hover or arrow keys show every series at that position; the table view (on by
 * default in reports, behind "show as table" on the dashboard) keeps every value reachable without colour.
 */
export function Chart({
  title,
  points,
  series,
  kind,
  format,
  rtl,
  height = 220,
  tableLabel,
  showTable,
  xLabel,
}: {
  title: string;
  points: ChartPoint[];
  series: ChartSeries[];
  kind: "bars" | "line";
  format: (n: number) => string;
  rtl?: boolean;
  height?: number;
  tableLabel?: string;
  showTable?: boolean;
  xLabel: string;
}) {
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  // Draw at the container's real width so axis text stays at its true size.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e?.contentRect.width ?? 0);
      if (w > 0) setW(Math.max(280, w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const shown = series.slice(0, 3);
  const H = height;
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const max = Math.max(0, ...points.flatMap((p) => shown.map((s) => p.values[s.key] ?? 0)));
  const ticks = useMemo(() => niceTicks(max), [max]);
  const top = ticks[ticks.length - 1] || 1;
  const n = Math.max(1, points.length);
  const band = plotW / n;
  // Right-to-left languages read time from right to left.
  const xAt = (i: number) => PAD.left + (rtl ? (n - 1 - i) * band : i * band);
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 70))));
  const groupW = Math.max(2, Math.min(band * 0.72, 18 * shown.length + 2 * (shown.length - 1)));
  const barW = Math.max(1, (groupW - 2 * (shown.length - 1)) / shown.length);

  const move = (i: number) => setActive(Math.max(0, Math.min(n - 1, i)));
  const tip = active !== null ? points[active] : null;
  const tipX = active !== null ? xAt(active) + band / 2 : 0;

  return (
    <figure className="m-0">
      <figcaption className="sr-only">{title}</figcaption>
      {shown.length >= 2 ? (
        <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-hidden="true">
          {shown.map((s, i) => (
            <li key={s.key} className="flex items-center gap-1.5">
              {kind === "bars" ? (
                <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: SERIES_COLORS[i] }} />
              ) : (
                <span className="inline-block h-0.5 w-4 rounded" style={{ background: SERIES_COLORS[i] }} />
              )}
              {s.label}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="relative" ref={box}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full touch-pan-y outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] rounded-lg"
          role="img"
          aria-label={title}
          tabIndex={0}
          onKeyDown={(e) => {
            const forward = rtl ? "ArrowLeft" : "ArrowRight";
            const back = rtl ? "ArrowRight" : "ArrowLeft";
            if (e.key === forward) move((active ?? -1) + 1);
            else if (e.key === back) move((active ?? n) - 1);
            else if (e.key === "Escape") setActive(null);
            else return;
            e.preventDefault();
          }}
          onBlur={() => setActive(null)}
          onPointerLeave={() => setActive(null)}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const px = ((e.clientX - r.left) / r.width) * W - PAD.left;
            if (px < 0 || px > plotW) return;
            const slot = Math.floor(px / band);
            move(rtl ? n - 1 - slot : slot);
          }}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={t === 0 ? 1 : 0.75} />
              <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="11" fill="var(--muted)" direction="ltr">
                {format(t)}
              </text>
            </g>
          ))}
          {active !== null ? <rect x={xAt(active)} y={PAD.top} width={band} height={plotH} rx={Math.min(10, band / 2)} fill="var(--foreground)" opacity={0.06} /> : null}
          {kind === "bars"
            ? points.map((p, i) =>
                shown.map((s, k) => {
                  const v = p.values[s.key] ?? 0;
                  if (v <= 0) return null;
                  const x0 = xAt(i) + (band - groupW) / 2 + (rtl ? shown.length - 1 - k : k) * (barW + 2);
                  const h = Math.max(1, y(0) - y(v));
                  const r = Math.min(barW / 2, 8, h);
                  // Rounded data end, square at the baseline.
                  const d = `M${x0},${y(0)} V${y(v) + r} Q${x0},${y(v)} ${x0 + r},${y(v)} H${x0 + barW - r} Q${x0 + barW},${y(v)} ${x0 + barW},${y(v) + r} V${y(0)} Z`;
                  return <path key={`${i}-${s.key}`} d={d} fill={SERIES_COLORS[k]} opacity={active === null || active === i ? 1 : 0.55} />;
                }),
              )
            : shown.map((s, k) => {
                const d = points.map((p, i) => `${i ? "L" : "M"}${xAt(i) + band / 2},${y(p.values[s.key] ?? 0)}`).join(" ");
                return (
                  <g key={s.key}>
                    <path d={d} fill="none" stroke={SERIES_COLORS[k]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                    {active !== null ? (
                      <circle cx={xAt(active) + band / 2} cy={y(points[active]?.values[s.key] ?? 0)} r={4.5} fill={SERIES_COLORS[k]} stroke="var(--surface)" strokeWidth={2} />
                    ) : null}
                  </g>
                );
              })}
          {points.map((p, i) =>
            i % labelEvery === 0 ? (
              <text key={p.x + i} x={xAt(i) + band / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--muted)">
                {p.x}
              </text>
            ) : null,
          )}
        </svg>
        {tip ? (
          <div
            role="status"
            className="pointer-events-none absolute top-2 z-10 min-w-36 rounded-xl border border-border bg-surface px-3 py-2 text-xs shadow-lg"
            style={{ [tipX > W / 2 ? "right" : "left"]: `${(tipX > W / 2 ? (W - tipX) / W : tipX / W) * 100}%` } as React.CSSProperties}
          >
            <p className="mb-1 text-muted">{tip.x}</p>
            {shown.map((s, k) => (
              <p key={s.key} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-muted">
                  <span className="inline-block h-0.5 w-3 rounded" style={{ background: SERIES_COLORS[k] }} />
                  {s.label}
                </span>
                <b className="tabular-nums" dir="ltr">
                  {format(tip.values[s.key] ?? 0)}
                </b>
              </p>
            ))}
          </div>
        ) : null}
      </div>
      {showTable === undefined ? null : (
        <details className="mt-2 text-sm" open={showTable}>
          <summary className="cursor-pointer text-xs text-muted hover:text-foreground">{tableLabel}</summary>
          <div className="mt-2 max-h-64 overflow-auto">
            <table className="w-full text-xs" aria-describedby={id}>
              <thead className="text-muted">
                <tr>
                  <th className="py-1 pe-3 text-start font-medium">{xLabel}</th>
                  {shown.map((s) => (
                    <th key={s.key} className="py-1 pe-3 text-end font-medium">
                      {s.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {points.map((p, i) => (
                  <tr key={p.x + i} className="border-t border-border">
                    <td className="py-1 pe-3">{p.x}</td>
                    {shown.map((s) => (
                      <td key={s.key} className="py-1 pe-3 text-end tabular-nums" dir="ltr">
                        {format(p.values[s.key] ?? 0)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <span id={id} className="sr-only">
            {title}
          </span>
        </details>
      )}
    </figure>
  );
}
