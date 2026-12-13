"use client";

import { motion } from "framer-motion";
import { useId, useRef } from "react";

/**
 * Accessible segmented tabs: a white pill slides to the selected tab (arrow keys move between tabs, mirrored in
 * RTL by the browser's reading order).
 */
export function Tabs<K extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { key: K; label: React.ReactNode; badge?: React.ReactNode }[];
  value: K;
  onChange: (k: K) => void;
  label: string;
}) {
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const rtl = document.documentElement.dir === "rtl";
    const next = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const j = (i + next + tabs.length) % tabs.length;
    refs.current[j]?.focus();
    onChange(tabs[j]!.key);
  };
  return (
    <div role="tablist" aria-label={label} className="well inline-flex max-w-full flex-wrap gap-0.5 rounded-[20px] p-[3px]">
      {tabs.map((tab, i) => {
        const selected = tab.key === value;
        return (
          <button
            key={tab.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            id={`${base}-${tab.key}`}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.key)}
            onKeyDown={(e) => onKey(e, i)}
            className={`relative inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold transition-colors ${
              selected ? "text-foreground" : "text-muted hover:text-foreground"
            }`}
          >
            {selected ? (
              <motion.span
                layoutId={`${base}-pill`}
                aria-hidden="true"
                className="absolute inset-0 -z-0 rounded-full bg-surface shadow-[0_2px_8px_rgb(22_23_92/0.1)] dark:bg-white/15"
                transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              />
            ) : null}
            <span className="relative z-[1] inline-flex items-center gap-1.5">
              {tab.label}
              {tab.badge}
            </span>
          </button>
        );
      })}
    </div>
  );
}
