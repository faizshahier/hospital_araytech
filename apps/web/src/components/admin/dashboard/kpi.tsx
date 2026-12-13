"use client";

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { useEffect, useId } from "react";
import type { IconType } from "react-icons";
import { FaArrowRight } from "react-icons/fa6";
import { Link } from "@/i18n/navigation";

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];
const IN_OUT: [number, number, number, number] = [0.65, 0, 0.35, 1];

/** A figure that counts up to its value through a formatter (shows the value at once for "reduce motion"). */
export function Count({ value, format, delay = 0.35, duration = 1.2 }: { value: number; format: (n: number) => string; delay?: number; duration?: number }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(reduce ? value : 0);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const c = animate(mv, value, { duration, delay, ease: [0.33, 1, 0.68, 1] });
    return () => c.stop();
  }, [value, duration, delay, reduce, mv]);
  return <motion.span>{text}</motion.span>;
}

export type TileTone = "sky" | "mint" | "lemon" | "coral" | "glass";
const TONE: Record<TileTone, string> = {
  sky: "tile tile-sky",
  mint: "tile tile-mint",
  lemon: "tile tile-lemon",
  coral: "tile tile-coral",
  glass: "glass",
};

/** A key figure: label, a counting value, a line under it, a small picture and a link to the page behind it. */
export function KpiTile({
  i,
  tone,
  icon: Icon,
  label,
  value,
  sub,
  visual,
  href,
  more,
}: {
  i: number;
  tone: TileTone;
  icon: IconType;
  label: string;
  value: React.ReactNode;
  sub?: string;
  visual?: React.ReactNode;
  href?: string;
  more?: string;
}) {
  return (
    <motion.article
      className={`${TONE[tone]} grid min-w-0 content-between gap-3 rounded-[22px] px-5 pb-4 pt-[18px] max-sm:gap-2 max-sm:p-3.5`}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay: 0.2 + i * 0.07 }}
      whileHover={{ y: -3, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } }}
    >
      <h2 className="flex items-center gap-2 text-[12.5px] font-semibold text-muted">
        <Icon aria-hidden="true" className="shrink-0" />
        <span className="min-w-0">{label}</span>
      </h2>
      <div className="flex items-end justify-between gap-3">
        <div className="grid min-w-0 gap-1.5">
          <p className="break-words text-[26px] font-semibold leading-[1.1] tracking-[-0.025em] tabular-nums max-sm:text-[21px]">{value}</p>
          {sub ? <p className="text-[12.5px] text-muted">{sub}</p> : null}
        </div>
        {visual ? (
          <div className="flex h-11 w-[84px] flex-none items-end justify-end max-sm:hidden" aria-hidden="true">
            {visual}
          </div>
        ) : null}
      </div>
      {href && more ? (
        <Link
          href={href}
          className="inline-flex items-center gap-1.5 border-t border-dashed border-border-strong pt-2.5 text-[12.5px] font-semibold text-muted underline decoration-border-strong underline-offset-[3px] hover:text-foreground hover:decoration-current"
        >
          {more}
          <FaArrowRight aria-hidden="true" className="text-[10px] rtl:-scale-x-100" />
        </Link>
      ) : null}
    </motion.article>
  );
}

const fillY = (v: number, max: number) => (1 - Math.min(1, max ? v / max : 0)) * 100;

/** A few rounded bars, the last one in ink. */
export function MiniBars({ values, delay = 0.45 }: { values: number[]; delay?: number }) {
  const max = Math.max(...values, 1);
  return (
    <span className="flex h-[42px] items-stretch gap-[5px]">
      {values.map((v, i) => (
        <span key={i} className="well relative w-[13px] overflow-hidden rounded-[5px]">
          <motion.span
            className="absolute inset-0 rounded-[5px]"
            style={{ background: i === values.length - 1 ? "var(--foreground)" : "color-mix(in srgb, var(--foreground) 32%, transparent)" }}
            initial={{ y: "100%" }}
            animate={{ y: `${fillY(v * 0.92, max)}%` }}
            transition={{ duration: 1, ease: EASE, delay: delay + i * 0.08 }}
          />
        </span>
      ))}
    </span>
  );
}

/** A line that draws itself, with a dot on the latest value. Always runs left to right (time). */
export function Spark({ values, delay = 0.45 }: { values: number[]; delay?: number }) {
  const id = useId().replace(/:/g, "");
  if (values.length < 2) return null;
  const lo = Math.min(...values) * 0.9;
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const xy = values.map((v, i) => [4 + i * (76 / (values.length - 1)), 34 - ((v - lo) / span) * 28] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const end = xy[xy.length - 1]!;
  return (
    <svg viewBox="0 0 84 40" className="h-10 w-[84px] overflow-visible" style={{ direction: "ltr" }}>
      <defs>
        <linearGradient id={`${id}g`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--foreground)", stopOpacity: 0.22 }} />
          <stop offset="1" style={{ stopColor: "var(--foreground)", stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <motion.path d={`${line} L80 40 L4 40 Z`} fill={`url(#${id}g)`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: delay + 0.6 }} />
      <motion.path d={line} fill="none" stroke="var(--foreground)" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.3, ease: IN_OUT, delay }} />
      <motion.circle cx={end[0]} cy={end[1]} r={3.2} fill="var(--surface)" stroke="var(--foreground)" strokeWidth={2.2} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ duration: 0.5, delay: delay + 1.15 }} />
    </svg>
  );
}

/** A small ring with the share in the middle. */
export function MiniRing({ share, text, delay = 0.45 }: { share: number; text: string; delay?: number }) {
  return (
    <span className="relative h-[46px] w-[46px]">
      <svg viewBox="0 0 44 44" className="h-full w-full -rotate-90">
        <circle cx="22" cy="22" r="17" fill="none" strokeWidth={5} stroke="var(--well)" />
        <motion.circle cx="22" cy="22" r="17" fill="none" strokeWidth={5} stroke="var(--foreground)" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: Math.max(0.001, Math.min(1, share)) }} transition={{ duration: 1.4, ease: IN_OUT, delay }} />
      </svg>
      <b className="absolute inset-0 grid place-items-center text-[10.5px] font-semibold">{text}</b>
    </span>
  );
}

const TICKS = 31;
const GAUGE_ARC = "M30 125 A90 90 0 0 1 210 125";
const TICK_LINES = Array.from({ length: TICKS }, (_, i) => {
  const a = Math.PI - (i / (TICKS - 1)) * Math.PI;
  const r1 = 104;
  const r2 = i % 5 === 0 ? 113 : 109;
  return { x1: 120 + r1 * Math.cos(a), y1: 125 - r1 * Math.sin(a), x2: 120 + r2 * Math.cos(a), y2: 125 - r2 * Math.sin(a) };
});

/** A half-circle gauge (0–100) whose arc, knob and ticks follow one tweened value. Drawn left to right. */
export function Gauge({ value, label, center, sub }: { value: number; label: string; center: string; sub: string }) {
  const id = useId().replace(/:/g, "");
  const reduce = useReducedMotion();
  const v = useMotionValue(reduce ? value : 0);
  useEffect(() => {
    if (reduce) {
      v.set(value);
      return;
    }
    const c = animate(v, value, { duration: 1.7, delay: 0.45, ease: IN_OUT });
    return () => c.stop();
  }, [value, reduce, v]);
  const len = useTransform(v, (x) => Math.max(0.001, x / 100));
  const kx = useTransform(v, (x) => 120 + 90 * Math.cos(Math.PI - (x / 100) * Math.PI));
  const ky = useTransform(v, (x) => 125 - 90 * Math.sin(Math.PI - (x / 100) * Math.PI));
  const lit = Math.round((value / 100) * (TICKS - 1));
  return (
    <div className="relative mx-auto mt-0.5 w-full max-w-[290px]">
      <svg viewBox="0 0 240 136" className="block h-auto w-full overflow-visible" role="img" aria-label={label} style={{ direction: "ltr" }}>
        <defs>
          <linearGradient id={`${id}g`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" style={{ stopColor: "var(--tile-sky)" }} />
            <stop offset=".55" style={{ stopColor: "var(--tile-mint)" }} />
            <stop offset="1" style={{ stopColor: "var(--tile-lemon)" }} />
          </linearGradient>
        </defs>
        <g>
          {TICK_LINES.map((tk, i) => (
            <motion.line
              key={i}
              x1={tk.x1}
              y1={tk.y1}
              x2={tk.x2}
              y2={tk.y2}
              stroke="var(--foreground)"
              strokeWidth={2}
              strokeLinecap="round"
              initial={{ opacity: 0.14 }}
              animate={{ opacity: value > 0 && i <= lit ? 0.85 : 0.14 }}
              transition={{ duration: 0.25, delay: reduce ? 0 : 0.45 + (i / (TICKS - 1)) * 1.6 }}
            />
          ))}
        </g>
        <path d={GAUGE_ARC} fill="none" stroke="var(--well)" strokeWidth={16} strokeLinecap="round" />
        <motion.path d={GAUGE_ARC} fill="none" stroke={`url(#${id}g)`} strokeWidth={16} strokeLinecap="round" style={{ pathLength: len }} />
        <motion.circle r={10} cx={kx} cy={ky} fill="var(--tile-ink)" stroke="var(--foreground)" strokeWidth={3} />
        <motion.circle r={4} cx={kx} cy={ky} fill="var(--foreground)" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 grid justify-items-center gap-0.5 text-center">
        <b className="text-[34px] font-semibold leading-none tracking-[-0.035em] tabular-nums">{center}</b>
        <small className="text-xs text-muted">{sub}</small>
      </div>
    </div>
  );
}
