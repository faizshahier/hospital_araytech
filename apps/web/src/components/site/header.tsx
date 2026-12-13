"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { FaAsterisk, FaBars, FaRegCalendar, FaRightToBracket, FaXmark } from "react-icons/fa6";
import { Link, usePathname } from "@/i18n/navigation";
import { SiteLanguageSwitcher } from "./site-language-switcher";
import { SITE_LINKS } from "./site-links";

export function SiteHeader({ shortName }: { shortName: string }) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <header className="sticky top-0 z-50 bg-page/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 border-b border-navy/10 px-6 py-4 sm:px-14">
        <Link href="/" className="flex items-center gap-2 text-lg font-bold">
          <FaAsterisk aria-hidden="true" className="text-2xl text-blue" /> {shortName}
        </Link>

        <nav aria-label={t("main")} className="hidden gap-1 rounded-full bg-navy/5 p-1 text-sm font-medium lg:flex">
          {SITE_LINKS.map((link) => {
            const active = isActive(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`relative rounded-full px-5 py-2 transition-colors ${active ? "text-white" : "text-gray hover:text-navy"}`}
              >
                {active && (
                  <motion.span
                    layoutId="nav-pill"
                    className="absolute inset-0 rounded-full bg-blue shadow-lg shadow-blue/30"
                    transition={{ type: "spring", stiffness: 400, damping: 32 }}
                  />
                )}
                <span className="relative">{t(link.key)}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <SiteLanguageSwitcher />
          {/* Staff go to the clinic system; /admin shows the login page when signed out. No prefetch: visitors never load the admin code. */}
          <Link
            href="/admin"
            prefetch={false}
            className="hidden items-center gap-2 rounded-full border border-navy/15 bg-white/70 px-5 py-3 text-sm font-semibold text-navy transition hover:border-blue hover:text-blue lg:flex"
          >
            <FaRightToBracket aria-hidden="true" className="rtl:-scale-x-100" /> {t("signIn")}
          </Link>
          <Link
            href="/contact#booking"
            className="hidden items-center gap-2 rounded-full bg-navy px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-navy/20 transition hover:bg-blue hover:shadow-blue/30 lg:flex"
          >
            <FaRegCalendar aria-hidden="true" /> {t("book")}
          </Link>
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-label={open ? t("closeMenu") : t("menu")}
            aria-expanded={open}
            aria-controls="site-mobile-nav"
            className="rounded-full p-2 text-2xl transition-colors hover:bg-navy/5 active:bg-navy/10 lg:hidden"
          >
            {open ? <FaXmark aria-hidden="true" /> : <FaBars aria-hidden="true" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.nav
            id="site-mobile-nav"
            aria-label={t("main")}
            className="overflow-hidden px-6 lg:hidden"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            {SITE_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                aria-current={isActive(link.href) ? "page" : undefined}
                className={`block border-b border-navy/10 py-3.5 font-medium ${isActive(link.href) ? "text-blue" : ""}`}
              >
                {t(link.key)}
              </Link>
            ))}
            <Link
              href="/contact#booking"
              onClick={() => setOpen(false)}
              className="mb-3 mt-5 flex items-center justify-center gap-2 rounded-full bg-navy py-3.5 font-semibold text-white transition-colors hover:bg-blue active:bg-blue"
            >
              <FaRegCalendar aria-hidden="true" /> {t("book")}
            </Link>
            <Link
              href="/admin"
              prefetch={false}
              onClick={() => setOpen(false)}
              className="mb-6 flex items-center justify-center gap-2 rounded-full border border-navy/15 py-3.5 font-semibold text-navy transition-colors hover:border-blue hover:text-blue"
            >
              <FaRightToBracket aria-hidden="true" className="rtl:-scale-x-100" /> {t("signIn")}
            </Link>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
