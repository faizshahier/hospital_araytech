"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { FaCheck, FaGlobe } from "react-icons/fa6";
import { LOCALES, LOCALE_INFO } from "@arya-hms/shared";
import { Link, usePathname } from "@/i18n/navigation";

const SHORT: Record<string, string> = { en: "EN", fa: "دری", ps: "پښتو" };

/** "🌐 دری" button that opens English / دری / پښتو (legacy design). Changing language changes the URL. */
export function SiteLanguageSwitcher() {
  const t = useTranslations("nav");
  const current = useLocale();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    const close = (e: Event) => {
      if ((e instanceof KeyboardEvent && e.key === "Escape") || (e instanceof MouseEvent && !box.current?.contains(e.target as Node))) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label={`${SHORT[current]} — ${t("language")}`}
        aria-expanded={open}
        aria-controls={listId}
        className="flex items-center gap-2 rounded-full border border-navy/10 bg-white px-4 py-2.5 text-sm font-semibold transition hover:border-blue"
      >
        <FaGlobe aria-hidden="true" className="text-base" /> {SHORT[current]}
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            id={listId}
            initial={{ opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ duration: 0.15 }}
            className="absolute end-0 top-full z-50 mt-2 w-40 overflow-hidden rounded-2xl bg-white p-1.5 shadow-xl shadow-navy/10"
          >
            {LOCALES.map((l) => (
              <li key={l}>
                <Link
                  href={pathname}
                  locale={l}
                  lang={LOCALE_INFO[l].htmlLang}
                  hrefLang={LOCALE_INFO[l].htmlLang}
                  aria-current={l === current ? "true" : undefined}
                  onClick={() => setOpen(false)}
                  className={`flex w-full items-center justify-between rounded-xl px-4 py-2.5 text-sm transition ${
                    l === current ? "bg-lavender-light font-semibold text-blue" : "hover:bg-page"
                  }`}
                >
                  {LOCALE_INFO[l].nativeName}
                  {l === current && <FaCheck aria-hidden="true" />}
                </Link>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
