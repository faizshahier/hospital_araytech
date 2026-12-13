"use client";

import { motion } from "framer-motion";
import type { Content } from "@/lib/site";
import { BrainNetwork } from "../brain-network";
import { Button } from "../button";
import { Reveal, Stagger, StaggerItem, ease } from "../motion";

/** brain: tag, title, text, cta, stats[{value,label}] — dark section with the moving brain network. */
export function BrainSection({ content }: { content: Content }) {
  const stats = (content.stats ?? []) as { value: string; label: string }[];
  return (
    <section className="panel relative grid items-center gap-10 overflow-hidden bg-navy text-white lg:grid-cols-2">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -start-20 top-1/2 h-[28rem] w-[28rem] -translate-y-1/2 rounded-full bg-blue/40 blur-3xl"
      />
      <motion.div
        className="relative order-last aspect-square w-full lg:order-none"
        initial={{ opacity: 0, scale: 0.9 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: true, amount: "some" }}
        transition={{ duration: 1.2, ease }}
      >
        <BrainNetwork color="190, 194, 255" className="h-full w-full rtl:-scale-x-100" />
      </motion.div>

      <div className="relative">
        <Reveal>
          <span className="inline-block rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase text-white">
            # {content.tag}
          </span>
          <h2 className="heading mt-6 text-white">{content.title}</h2>
          <p className="mt-6 max-w-lg leading-relaxed text-white/75">{content.text}</p>
        </Reveal>

        <Stagger as="dl" className="mt-10 grid grid-cols-3 gap-4 border-t border-white/15 pt-8">
          {stats.map((s) => (
            <StaggerItem key={s.label} className="flex flex-col-reverse">
              <dt className="mt-2 text-xs leading-snug text-white/70">{s.label}</dt>
              <dd className="text-3xl font-semibold text-lavender">{s.value}</dd>
            </StaggerItem>
          ))}
        </Stagger>

        <Reveal delay={0.2} className="mt-10">
          <Button href="/contact#booking" variant="white">
            {content.cta}
          </Button>
        </Reveal>
      </div>
    </section>
  );
}

