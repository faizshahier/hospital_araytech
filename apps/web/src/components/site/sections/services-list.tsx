"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useLocale } from "next-intl";
import { useState } from "react";
import { GoArrowUpRight } from "react-icons/go";
import { LOCALE_INFO, type Locale, type PublicMedia, type PublicService } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import type { Content } from "@/lib/site";
import { Button } from "../button";
import { CmsIcon } from "../icons";
import { Reveal, Stagger, StaggerItem } from "../motion";
import { Photo } from "../photo";
import { Tag } from "../tag";

interface Props {
  /** services: tag, title, book */
  content: Content;
  services: PublicService[];
  hospital: string;
  detailsLabel: string;
  photo?: PublicMedia;
  headingLevel?: "h1" | "h2";
}

/** Numbered list — choose a service to see its summary, with a link to its own page. */
export function ServicesList({ content, services, hospital, detailsLabel, photo, headingLevel = "h2" }: Props) {
  const [active, setActive] = useState(0);
  const rtl = LOCALE_INFO[useLocale() as Locale].dir === "rtl";
  const service = services[active];
  const Heading = headingLevel;
  if (!service) return null;

  return (
    <section className="panel" aria-labelledby="services-heading">
      <Reveal className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
        <div>
          <Tag>{content.tag}</Tag>
          <Heading id="services-heading" className="heading mt-6 max-w-xl">
            {content.title}
          </Heading>
        </div>
        <Button href="/contact#booking" className="self-start sm:self-auto">
          {content.book}
        </Button>
      </Reveal>

      <div className="mt-14 grid items-center gap-10 lg:grid-cols-[1fr_0.75fr_0.45fr]">
        <Stagger as="ul">
          {services.map((s, i) => (
            <StaggerItem as="li" key={s.slug}>
              <button
                type="button"
                onClick={() => setActive(i)}
                aria-pressed={active === i}
                className={`flex w-full items-center gap-6 border-b py-5 text-start text-xl transition-colors ${
                  active === i ? "border-blue text-blue" : "border-navy/10 hover:text-blue"
                }`}
              >
                <span className={`font-serif text-sm italic transition-colors ${active === i ? "text-blue" : "text-gray"}`}>
                  0{i + 1}
                </span>
                <motion.span animate={{ x: active === i ? (rtl ? -8 : 8) : 0 }}>{s.title}</motion.span>
              </button>
            </StaggerItem>
          ))}
        </Stagger>

        <Reveal delay={0.1}>
          <Photo media={service.media ?? photo} className="aspect-[4/4.4] rounded-3xl" sizes="(min-width: 1024px) 30vw, 100vw" />
        </Reveal>

        <Reveal delay={0.2} className="rounded-3xl bg-gradient-to-b from-white to-lavender-light p-7 shadow-xl shadow-navy/5">
          <AnimatePresence mode="wait">
            <motion.div
              key={active}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.25 }}
              aria-live="polite"
            >
              <span aria-hidden="true" className="grid h-12 w-12 place-items-center rounded-full bg-white text-xl text-blue shadow-sm">
                <CmsIcon name={service.icon} />
              </span>
              <p className="mt-5 font-semibold">{service.title}</p>
              <p className="mt-2 text-sm italic leading-relaxed text-gray">{service.summary}</p>
              <Link
                href={`/services/${service.slug}`}
                className="group mt-4 inline-flex items-center gap-1 text-sm font-semibold text-blue hover:text-navy"
              >
                {detailsLabel}
                <span className="sr-only">: {service.title}</span>
                <GoArrowUpRight aria-hidden="true" className="rtl:-scale-x-100" />
              </Link>
            </motion.div>
          </AnimatePresence>
          <p className="mt-5 text-xs text-gray">{hospital}</p>
        </Reveal>
      </div>
    </section>
  );
}
