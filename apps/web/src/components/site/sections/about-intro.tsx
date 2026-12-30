"use client";

import { motion } from "framer-motion";
import { FaBrain } from "react-icons/fa6";
import type { PublicMedia } from "@arya-hms/shared";
import type { Content } from "@/lib/site";
import { Button } from "../button";
import { Reveal } from "../motion";
import { Photo } from "../photo";
import { Tag } from "../tag";

/** about: tag, title, bio[], more, cta. `full` shows the whole biography (About page). */
export function AboutIntro({ content, full, photo }: { content: Content; full: boolean; photo?: PublicMedia }) {
  const bio = (content.bio ?? []) as string[];
  const Heading = full ? "h1" : "h2";
  return (
    <section className="panel grid items-center gap-14 lg:grid-cols-2">
      <Reveal>
        <Tag>{content.tag}</Tag>
        <Heading className="heading mt-6">{content.title}</Heading>
        <div className="mt-6 space-y-4 leading-relaxed text-gray">
          {(full ? bio : bio.slice(0, 1)).map((text) => (
            <p key={text}>{text}</p>
          ))}
        </div>
        <div className="mt-10">
          <Button href={full ? "/contact#booking" : "/about"}>{full ? content.cta : content.more}</Button>
        </div>
      </Reveal>

      <Reveal delay={0.15} className="relative py-10">
        <motion.div
          aria-hidden="true"
          className="absolute inset-x-[22%] -inset-y-[10%] rounded-full border border-navy/20"
          initial={{ scale: 0.6, opacity: 0 }}
          whileInView={{ scale: 1, opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 1, delay: 0.3 }}
        />
        <Photo media={photo} className="relative aspect-[16/10] w-full rounded-3xl shadow-xl" />
        <motion.span
          aria-hidden="true"
          className="absolute -bottom-1 start-[calc(50%-1.75rem)] grid h-14 w-14 place-items-center rounded-full bg-white text-blue shadow-lg"
          animate={{ y: [0, -10, 0] }}
          transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
        >
          <FaBrain />
        </motion.span>
      </Reveal>
    </section>
  );
}
