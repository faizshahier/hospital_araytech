"use client";

import { motion, type Variants } from "framer-motion";
import { FaBrain, FaCrown } from "react-icons/fa6";
import { GoArrowUpRight } from "react-icons/go";
import type { PublicCredential, PublicMedia } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import type { Content } from "@/lib/site";
import { Badge } from "../badge";
import { Button } from "../button";
import { ease, fadeUp } from "../motion";
import { Photo } from "../photo";

const group = (delay = 0): Variants => ({
  hidden: {},
  show: { transition: { staggerChildren: 0.08, delayChildren: delay } },
});
const lift = { whileHover: { y: -6 }, transition: { type: "spring" as const, stiffness: 300, damping: 20 } };

interface Props {
  /** hero: heading[{text, accent?}], cta, cardTitle, cardText, learnMore, fellowship, societiesTitle, societiesText, first, firstSource */
  content: Content;
  doctorTitle: string;
  badgeText: string;
  rtl: boolean;
  memberships: PublicCredential[];
  photo?: PublicMedia;
  secondaryPhoto?: PublicMedia;
}

export function Hero({ content, doctorTitle, badgeText, rtl, memberships, photo, secondaryPhoto }: Props) {
  const heading = (content.heading ?? []) as { text: string; accent?: boolean }[];
  // The heading appears word by word; accent words get the softer serif style.
  const words = heading.flatMap((part) => part.text.split(" ").map((w) => ({ w, serif: !!part.accent })));

  return (
    <section className="mx-auto max-w-6xl px-3 pt-3">
      <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-lavender-light via-lavender-light to-cream px-6 pb-48 pt-14 sm:px-14 lg:pb-56 lg:pt-24">
        <motion.div className="relative z-10 max-w-lg" initial="hidden" animate="show" variants={group(0.1)}>
          <motion.span variants={fadeUp} className="inline-block text-[11px] font-bold uppercase tracking-widest">
            # {doctorTitle}
          </motion.span>
          <motion.h1
            variants={group()}
            className="mt-6 text-5xl font-semibold leading-[1.05] tracking-tight lg:text-6xl"
          >
            {/* A real space after each word, so screen readers and search engines read the words correctly. */}
            {words.map(({ w, serif }, i) => (
              <span key={i}>
                <motion.span variants={fadeUp} className={`inline-block ${serif ? "font-serif font-normal italic" : ""}`}>
                  {w}
                </motion.span>{" "}
              </span>
            ))}
          </motion.h1>
          <motion.div variants={fadeUp} className="mt-10">
            <Button href="/contact#booking">{content.cta}</Button>
          </motion.div>
        </motion.div>

        <motion.div
          className="relative mt-10 aspect-[4/3] overflow-hidden rounded-3xl lg:absolute lg:bottom-0 lg:end-6 lg:mt-0 lg:aspect-auto lg:h-[88%] lg:w-[44%] lg:rounded-b-none lg:rounded-t-[2rem]"
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, ease, delay: 0.2 }}
        >
          <Photo media={photo} priority className="h-full w-full" sizes="(min-width: 1024px) 44vw, 100vw" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-lavender/60 to-transparent" />
        </motion.div>

        <motion.div
          className="absolute bottom-60 end-[41%] z-10 hidden xl:block"
          initial={{ scale: 0, rotate: -90 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 160, damping: 14, delay: 0.8 }}
          whileHover={{ scale: 1.08 }}
        >
          <Badge text={badgeText} rtl={rtl} className="relative" />
        </motion.div>
      </div>

      <motion.div
        className="relative z-10 -mt-40 grid gap-4 px-3 sm:px-11 lg:-mt-44 lg:grid-cols-[1.9fr_1fr_1fr]"
        initial="hidden"
        animate="show"
        variants={group(0.6)}
      >
        <motion.div
          variants={fadeUp}
          {...lift}
          className="grid gap-3 rounded-3xl bg-white/80 p-3 shadow-xl shadow-navy/5 backdrop-blur sm:grid-cols-3"
        >
          <div className="p-4">
            <h2 className="text-lg font-semibold">{content.cardTitle}</h2>
            <p className="mt-2 text-sm text-gray">{content.cardText}</p>
            <Link
              href="/services"
              className="group mt-6 inline-flex items-center gap-1 text-sm font-semibold transition-colors hover:text-blue"
            >
              {content.learnMore}{" "}
              <GoArrowUpRight
                aria-hidden="true"
                className="transition-transform rtl:-scale-x-100 motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:translate-x-0.5 motion-safe:rtl:group-hover:-translate-x-0.5"
              />
            </Link>
          </div>
          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <FaBrain aria-hidden="true" className="text-xl text-blue" />
            <p className="mt-6 text-sm text-gray">{content.fellowship}</p>
            <p className="mt-1 text-2xl font-semibold">FCPS</p>
          </div>
          <div className="hidden sm:block">
            <Photo media={secondaryPhoto} className="h-full min-h-36 rounded-2xl" sizes="200px" />
          </div>
        </motion.div>

        <motion.div variants={fadeUp} {...lift} className="rounded-3xl bg-white/80 p-7 shadow-xl shadow-navy/5 backdrop-blur">
          <p className="font-semibold">{content.societiesTitle}</p>
          <p className="text-sm text-gray">{content.societiesText}</p>
          <motion.ul variants={group(0.3)} className="mt-6 flex -space-x-2 rtl:space-x-reverse">
            {memberships.map((m) => (
              <motion.li
                key={m.code}
                title={m.title}
                variants={{ hidden: { scale: 0 }, show: { scale: 1, transition: { type: "spring", stiffness: 260, damping: 16 } } }}
                whileHover={{ y: -4, zIndex: 1 }}
                className="relative grid h-12 w-12 place-items-center rounded-full border-2 border-white bg-lavender-light text-[10px] font-bold"
              >
                <abbr title={m.title} className="no-underline">
                  {m.code}
                </abbr>
              </motion.li>
            ))}
          </motion.ul>
        </motion.div>

        <motion.div variants={fadeUp} {...lift} className="rounded-3xl bg-white/80 p-7 shadow-xl shadow-navy/5 backdrop-blur">
          <FaCrown aria-hidden="true" className="text-blue" />
          <p className="mt-4 italic leading-relaxed">{content.first}</p>
          <p className="mt-4 text-xs text-gray">{content.firstSource}</p>
        </motion.div>
      </motion.div>
    </section>
  );
}
