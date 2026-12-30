"use client";

import { motion } from "framer-motion";
import type { PublicMedia } from "@arya-hms/shared";
import type { Content } from "@/lib/site";
import { CmsIcon } from "../icons";
import { Reveal, Stagger, StaggerItem } from "../motion";
import { Photo } from "../photo";
import { Tag } from "../tag";

/**
 * why: tag, title, reasons[]. The legacy block's stray "Member of the American Association of Neurological
 * Surgeons" line under the heading is removed (master prompt D1); the block appears only on the home page.
 */
export function WhyUs({ content, icons, photo }: { content: Content; icons: string[]; photo?: PublicMedia }) {
  const reasons = (content.reasons ?? []) as string[];
  return (
    <section className="panel bg-white shadow-sm">
      <Reveal>
        <Tag>{content.tag}</Tag>
        <h2 className="heading mt-6 max-w-lg">{content.title}</h2>
      </Reveal>

      <Stagger as="ul" className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {reasons.map((title, i) => {
          return (
            <StaggerItem as="li" key={title}>
              <motion.div
                whileHover="hover"
                className="group flex h-full min-h-56 flex-col justify-between rounded-3xl bg-white p-7 shadow-[0_10px_40px_-10px_rgba(22,23,92,0.12)] transition-shadow hover:shadow-[0_20px_50px_-10px_rgba(22,23,92,0.22)]"
              >
                <motion.span
                  aria-hidden="true"
                  variants={{ hover: { rotate: 12, scale: 1.1 } }}
                  className="grid h-14 w-14 place-items-center rounded-full bg-lavender-light text-xl text-blue transition-colors group-hover:bg-blue group-hover:text-white"
                >
                  <CmsIcon name={icons[i]} />
                </motion.span>
                <h3 className="text-lg font-medium">{title}</h3>
              </motion.div>
            </StaggerItem>
          );
        })}
        <StaggerItem as="li">
          <Photo media={photo} className="h-full min-h-56 rounded-3xl" sizes="(min-width: 1024px) 25vw, 50vw" />
        </StaggerItem>
      </Stagger>
    </section>
  );
}
