"use client";

import { MotionConfig, motion, type Variants } from "framer-motion";

/*
 * Animation helpers from the legacy site:
 *   <Reveal>      fades + slides one block up when it scrolls into view
 *   <Stagger>     list/grid whose <StaggerItem> children appear one after another
 * People who turn on "reduce motion" get no movement (MotionProvider below).
 */

export const ease = [0.22, 1, 0.36, 1] as const;
const viewport = { once: true, amount: "some" as const, margin: "0px 0px -60px 0px" };

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 30 },
  show: { opacity: 1, y: 0, transition: { duration: 0.6, ease } },
};

export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

export function Reveal({
  children,
  className = "",
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 30 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={viewport}
      transition={{ duration: 0.6, ease, delay }}
    >
      {children}
    </motion.div>
  );
}

type Tag = "div" | "ul" | "li" | "figure" | "dl";

export function Stagger({ children, className = "", as = "div" }: { children: React.ReactNode; className?: string; as?: Tag }) {
  const Comp = motion[as];
  return (
    <Comp
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={viewport}
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.1 } } }}
    >
      {children}
    </Comp>
  );
}

export function StaggerItem({ children, className = "", as = "div" }: { children: React.ReactNode; className?: string; as?: Tag }) {
  const Comp = motion[as];
  return (
    <Comp className={className} variants={fadeUp}>
      {children}
    </Comp>
  );
}
