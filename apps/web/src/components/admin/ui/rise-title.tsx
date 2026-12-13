"use client";

import { motion, useReducedMotion } from "framer-motion";

/**
 * Page title that rides up out of a mask. The title moves as one line (never split into words or letters), so
 * Dari and Pashto letters stay joined and mixed-language titles keep their reading order.
 */
export function RiseTitle({ text, className = "" }: { text: string; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <h1 className={`-mb-[.12em] overflow-hidden pb-[.12em] text-[28px] font-semibold leading-[1.15] tracking-[-0.025em] lg:text-[clamp(28px,2.4vw,36px)] ${className}`}>
      <motion.span
        key={text}
        className="inline-block"
        initial={reduce ? false : { y: "110%" }}
        animate={{ y: 0 }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
      >
        {text}
      </motion.span>
    </h1>
  );
}
