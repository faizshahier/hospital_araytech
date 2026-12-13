"use client";

import { AnimatePresence, motion, MotionConfig, useReducedMotion } from "framer-motion";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FaArrowRightFromBracket, FaChevronDown, FaEllipsis, FaHouseMedical, FaMoon, FaSun, FaXmark } from "react-icons/fa6";
import { Link, usePathname } from "@/i18n/navigation";
import { ApiError } from "@/lib/api/client";
import { useLogout, useMe, useUpdatePreferences } from "@/lib/api/auth";
import { useRuntimeMessage } from "@/lib/use-message";
import { LanguageSwitcher } from "../language-switcher";
import { visibleNav, type AdminNavItem } from "./nav-items";
import { Button } from "./ui/button";
import { ToastProvider } from "./ui/toast";
import { NotificationBell } from "./notification-bell";

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];
/** All main tabs fit in the top bar from this width; below it the last ones move into a More menu. */
const WIDE = "(min-width: 1440px)";
const TABS_NARROW = 4;
/** Main pages that sit on the phone's bottom bar; the rest are in the More sheet. */
const PHONE_DOCK = 3;

function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");

/**
 * Admin layout in the white-glass style: a navy dock on the start side (clinic tools, notifications, theme,
 * sign out), pill tabs for the main pages across the top, and a drifting pastel mesh behind everything.
 * On phones the dock becomes a bar at the bottom with a More sheet.
 */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations();
  const message = useRuntimeMessage();
  const locale = useLocale();
  const pathname = usePathname();
  const me = useMe();
  const logout = useLogout();
  const prefs = useUpdatePreferences();
  const router = useRouter();
  const reduce = useReducedMotion();
  const wide = useMedia(WIDE);
  const systemDark = useMedia("(prefers-color-scheme: dark)");
  const [moreMenu, setMoreMenu] = useState(false);
  const [moreSheet, setMoreSheet] = useState(false);
  const moreBtn = useRef<HTMLButtonElement>(null);
  const sheetBtn = useRef<HTMLButtonElement>(null);

  // Apply the user's theme preference.
  const theme = me.data?.theme;
  useEffect(() => {
    if (!theme) return;
    if (theme === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  // Session gone (refresh failed): back to the login page.
  const unauthenticated = me.error instanceof ApiError && me.error.status === 401;
  useEffect(() => {
    if (unauthenticated) router.replace(`/${locale}/admin/login?next=${encodeURIComponent(window.location.pathname)}`);
  }, [unauthenticated, locale, router]);

  const closeMenu = useCallback(() => setMoreMenu(false), []);
  const closeSheet = useCallback(() => setMoreSheet(false), []);

  const signOut = async () => {
    await logout.mutateAsync().catch(() => undefined);
    router.replace(`/${locale}/admin/login`);
    router.refresh();
  };

  if (me.isPending || unauthenticated) {
    return (
      <div className="admin-backdrop flex min-h-dvh items-center justify-center" role="status" aria-live="polite">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden="true" />
        <span className="sr-only">{t("common.loading")}</span>
      </div>
    );
  }

  if (me.isError) {
    return (
      <div className="admin-backdrop flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center" role="alert">
        <div className="glass flex flex-col items-center gap-4 rounded-[22px] p-8">
          <p className="text-danger">{message(me.error)}</p>
          <Button variant="primary" onClick={() => me.refetch()}>
            {t("common.retry")}
          </Button>
        </div>
      </div>
    );
  }

  const user = me.data;
  const items = visibleNav(user.permissions);
  const main = items.filter((i) => i.group === "main");
  const tools = items.filter((i) => i.group === "tools");
  const isActive = (item: AdminNavItem) => (item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href));
  const label = (item: AdminNavItem) => t(`admin.nav.${item.key}`);

  const shownTabs = wide ? main : main.slice(0, TABS_NARROW);
  const overTabs = wide ? [] : main.slice(TABS_NARROW);
  const overActive = overTabs.find(isActive);
  const phoneDock = main.slice(0, PHONE_DOCK);
  const sheetItems = [...main.slice(PHONE_DOCK), ...tools];
  const sheetActive = sheetItems.find(isActive);

  const dark = theme === "dark" || (theme === "system" && systemDark);
  const toggleTheme = (btn: HTMLElement) => {
    const next = dark ? "light" : "dark";
    const flip = () => document.documentElement.setAttribute("data-theme", next);
    prefs.mutate({ theme: next });
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
    if (!doc.startViewTransition || reduce) {
      flip();
      return;
    }
    // A circular wipe from the button.
    const r = btn.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const end = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    doc
      .startViewTransition(flip)
      .ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
          { duration: 620, easing: "cubic-bezier(.65,0,.35,1)", pseudoElement: "::view-transition-new(root)" },
        );
      })
      .catch(() => undefined);
  };

  const ThemeIcon = dark ? FaSun : FaMoon;
  const themeLabel = dark ? t("admin.shell.themeLight") : t("admin.shell.themeDark");

  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <div className="admin-backdrop min-h-dvh">
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[80] focus:rounded-full focus:bg-surface focus:px-4 focus:py-2"
          >
            {t("common.skipToContent")}
          </a>

          {/* The dock: a navy pill on the start side (lg+), a bar at the bottom on phones. */}
          <div className="fixed inset-x-0 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 flex justify-center lg:inset-x-auto lg:inset-y-0 lg:start-5 lg:bottom-0 lg:items-center">
            <motion.nav
              aria-label={t("admin.shell.tools")}
              className="relative flex gap-1 rounded-full bg-[var(--dock-bg)] p-1.5 text-[var(--dock-fg)] shadow-[0_20px_40px_-18px_rgb(10_12_40/0.55)] backdrop-blur-[18px] lg:flex-col lg:p-2 dark:shadow-[inset_0_0_0_1px_var(--border),0_20px_40px_-18px_rgb(0_0_0/0.6)]"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.7, ease: EASE, delay: 0.1 }}
            >
              {/* Phones: the first main pages */}
              {phoneDock.map((item) => {
                const Icon = item.icon;
                return (
                  <Link key={item.key} href={item.href} aria-current={isActive(item) ? "page" : undefined} aria-label={label(item)} className="dock-btn lg:hidden">
                    <Icon aria-hidden="true" className="text-[17px]" />
                  </Link>
                );
              })}
              <span className="mx-1 my-2.5 w-px bg-white/15 lg:hidden" aria-hidden="true" />
              {/* Desktop: clinic tools */}
              {tools.map((item) => {
                const Icon = item.icon;
                return (
                  <Link key={item.key} href={item.href} aria-current={isActive(item) ? "page" : undefined} aria-label={label(item)} className="dock-btn max-lg:hidden">
                    <Icon aria-hidden="true" className="text-[17px]" />
                    <span className="dock-tip">{label(item)}</span>
                  </Link>
                );
              })}
              <button
                ref={sheetBtn}
                type="button"
                onClick={() => setMoreSheet((o) => !o)}
                aria-expanded={moreSheet}
                aria-haspopup="dialog"
                aria-controls={moreSheet ? "admin-more-sheet" : undefined}
                aria-label={t("admin.shell.morePages") + (sheetActive ? t("admin.shell.showing", { page: label(sheetActive) }) : "")}
                data-on={sheetActive ? "true" : undefined}
                className="dock-btn data-[on=true]:bg-white/15 data-[on=true]:opacity-100 lg:hidden"
              >
                <FaEllipsis aria-hidden="true" className="text-[17px]" />
              </button>
              {tools.length ? <span className="mx-1 my-2.5 w-px bg-white/15 max-lg:hidden lg:mx-2.5 lg:my-1 lg:h-px lg:w-auto" aria-hidden="true" /> : null}
              <NotificationBell variant="dock" />
              <button type="button" onClick={(e) => toggleTheme(e.currentTarget)} aria-label={themeLabel} className="dock-btn">
                <motion.span key={dark ? "sun" : "moon"} className="inline-flex" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.45, ease: EASE }}>
                  <ThemeIcon aria-hidden="true" className="text-[17px]" />
                </motion.span>
                <span className="dock-tip">{t("admin.shell.theme")}</span>
              </button>
              <button type="button" onClick={signOut} aria-label={t("auth.logout")} disabled={logout.isPending} className="dock-btn max-lg:hidden">
                <FaArrowRightFromBracket aria-hidden="true" className="text-[16px] rtl:-scale-x-100" />
                <span className="dock-tip">{t("auth.logout")}</span>
              </button>
            </motion.nav>
          </div>

          {/* Top bar: clinic name, the main pages as pill tabs, language and the signed-in user */}
          <motion.header
            className="mx-auto grid max-w-[100rem] grid-cols-[minmax(0,1fr)_auto] items-center gap-3.5 px-4 pb-3 pt-4 sm:px-6 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:gap-5 lg:pb-5 lg:pe-7 lg:ps-[104px] lg:pt-[22px]"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: EASE }}
          >
            <Link href="/admin" className="inline-flex min-w-0 items-center gap-2.5 rounded-[14px]">
              <span className="grid h-10 w-10 flex-none place-items-center rounded-[13px] bg-primary text-primary-foreground">
                <FaHouseMedical aria-hidden="true" className="text-lg" />
              </span>
              <span className="grid min-w-0 leading-[1.25]">
                <b className="truncate text-[16px] font-bold tracking-[-0.02em] md:text-[17px]">{t("common.appName")}</b>
                <small className="truncate text-xs text-muted max-xl:hidden">{user.fullName}</small>
              </span>
            </Link>

            <div className="relative hidden min-w-0 justify-self-center lg:block">
              <nav aria-label={t("admin.nav.label")} className="no-scrollbar max-w-full overflow-x-auto rounded-full bg-[var(--glass-bg)] shadow-[inset_0_0_0_1px_var(--glass-border)]">
                <div className="relative flex w-max gap-0.5 p-1">
                  {shownTabs.map((item) => {
                    const on = isActive(item);
                    return (
                      <Link
                        key={item.key}
                        href={item.href}
                        aria-current={on ? "page" : undefined}
                        className={`relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2.5 text-[13.5px] font-semibold transition-colors ${
                          on ? "text-primary-foreground" : "text-foreground hover:bg-[var(--well)]"
                        }`}
                      >
                        {on ? (
                          <motion.span layoutId="admin-tab-pill" aria-hidden="true" className="absolute inset-0 rounded-full bg-primary" transition={{ duration: 0.55, ease: EASE }} />
                        ) : null}
                        <span className="relative">{label(item)}</span>
                      </Link>
                    );
                  })}
                  {overTabs.length ? (
                    <button
                      ref={moreBtn}
                      type="button"
                      aria-expanded={moreMenu}
                      aria-controls={moreMenu ? "admin-more-menu" : undefined}
                      onClick={() => setMoreMenu((o) => !o)}
                      className={`relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2.5 text-[13.5px] font-semibold transition-colors ${
                        overActive ? "text-primary-foreground" : "text-foreground hover:bg-[var(--well)]"
                      }`}
                    >
                      {overActive ? (
                        <motion.span layoutId="admin-tab-pill" aria-hidden="true" className="absolute inset-0 rounded-full bg-primary" transition={{ duration: 0.55, ease: EASE }} />
                      ) : null}
                      <span className="relative inline-flex items-center gap-1.5">
                        {overActive ? label(overActive) : t("admin.shell.more")}
                        <FaChevronDown aria-hidden="true" className={`text-[10px] transition-transform ${moreMenu ? "rotate-180" : ""}`} />
                      </span>
                    </button>
                  ) : null}
                </div>
              </nav>
              <AnimatePresence>
                {moreMenu && overTabs.length ? (
                  <MoreMenu items={overTabs} isActive={isActive} label={label} onClose={closeMenu} triggerRef={moreBtn} />
                ) : null}
              </AnimatePresence>
            </div>

            <div className="flex items-center gap-2.5 justify-self-end">
              <Suspense>
                <LanguageSwitcher className="hidden sm:flex" />
              </Suspense>
              <span className="grid h-11 w-11 place-items-center rounded-full bg-[var(--glass-bg-subtle)] p-0.5 shadow-[inset_0_0_0_1px_var(--glass-border)]" title={user.fullName}>
                <span aria-hidden="true" className="grid h-[38px] w-[38px] place-items-center rounded-full bg-[var(--tile-sky)] text-[12px] font-bold text-[#16175c]">
                  {initialsOf(user.fullName)}
                </span>
                <span className="sr-only">{t("admin.shell.signedInAs", { name: user.fullName })}</span>
              </span>
            </div>
          </motion.header>

          <main id="main" tabIndex={-1} className="mx-auto min-w-0 max-w-[100rem] px-4 pb-[120px] outline-none sm:px-6 lg:pb-10 lg:pe-7 lg:ps-[104px]">
            {children}
          </main>

          <AnimatePresence>
            {moreSheet ? (
              <MoreSheet items={sheetItems} isActive={isActive} label={label} onClose={closeSheet} triggerRef={sheetBtn} onSignOut={signOut} signingOut={logout.isPending} />
            ) : null}
          </AnimatePresence>
        </div>
      </ToastProvider>
    </MotionConfig>
  );
}

/** The top bar's More menu (lg+, under 1440px wide). */
function MoreMenu({
  items,
  isActive,
  label,
  onClose,
  triggerRef,
}: {
  items: AdminNavItem[];
  isActive: (i: AdminNavItem) => boolean;
  label: (i: AdminNavItem) => string;
  onClose: () => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("a")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        triggerRef.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!ref.current?.contains(target) && !triggerRef.current?.contains(target)) onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [onClose, triggerRef]);
  return (
    <motion.div
      ref={ref}
      id="admin-more-menu"
      className="glass-strong absolute end-0 top-[calc(100%+10px)] z-50 w-[248px] rounded-[20px] p-1.5"
      initial={{ opacity: 0, y: -6, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.14 } }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
    >
      <ul className="grid gap-0.5">
        {items.map((item) => {
          const on = isActive(item);
          const Icon = item.icon;
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                aria-current={on ? "page" : undefined}
                onClick={onClose}
                className={`flex h-11 items-center gap-3 rounded-[14px] px-3 text-[14px] font-semibold transition-colors ${
                  on ? "bg-primary text-primary-foreground" : "hover:bg-[var(--well)]"
                }`}
              >
                <Icon aria-hidden="true" className={on ? "" : "text-muted"} />
                {label(item)}
              </Link>
            </li>
          );
        })}
      </ul>
    </motion.div>
  );
}

/** The phone's More sheet: the pages that are not on the bottom bar, the language and sign out. */
function MoreSheet({
  items,
  isActive,
  label,
  onClose,
  triggerRef,
  onSignOut,
  signingOut,
}: {
  items: AdminNavItem[];
  isActive: (i: AdminNavItem) => boolean;
  label: (i: AdminNavItem) => string;
  onClose: () => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  onSignOut: () => void;
  signingOut: boolean;
}) {
  const t = useTranslations();
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    onClose();
    triggerRef.current?.focus();
  }, [onClose, triggerRef]);
  useEffect(() => {
    (ref.current?.querySelector<HTMLElement>("[aria-current=page]") ?? ref.current?.querySelector<HTMLElement>("a,button"))?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      // Keep focus inside the sheet.
      if (e.key !== "Tab" || !ref.current) return;
      const els = [...ref.current.querySelectorAll<HTMLElement>("a,button")];
      const first = els[0];
      const last = els[els.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    const mq = window.matchMedia("(min-width: 1024px)");
    const wideNow = () => mq.matches && onClose();
    document.addEventListener("keydown", onKey);
    mq.addEventListener("change", wideNow);
    return () => {
      document.removeEventListener("keydown", onKey);
      mq.removeEventListener("change", wideNow);
    };
  }, [close, onClose]);
  return (
    <>
      <motion.button
        type="button"
        tabIndex={-1}
        aria-label={t("common.closeMenu")}
        onClick={close}
        className="fixed inset-0 z-[44] cursor-default bg-[rgb(10_12_32/0.32)] backdrop-blur-[2px] lg:hidden"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      />
      <motion.div
        ref={ref}
        id="admin-more-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={t("admin.shell.morePages")}
        className="glass-strong scroll-thin fixed inset-x-3 bottom-[calc(max(12px,env(safe-area-inset-bottom))+68px)] z-[45] mx-auto max-h-[calc(100dvh-110px)] max-w-[380px] overflow-y-auto rounded-[24px] p-2 text-foreground lg:hidden"
        initial={{ opacity: 0, y: 16, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10, scale: 0.98, transition: { duration: 0.16 } }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        style={{ transformOrigin: "bottom center" }}
      >
        <div className="flex items-center justify-between px-2.5 pb-0.5 pt-1">
          <p className="text-[15px] font-bold">{t("admin.shell.more")}</p>
          <button type="button" onClick={close} aria-label={t("common.close")} className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-[var(--well)] hover:text-foreground">
            <FaXmark aria-hidden="true" />
          </button>
        </div>
        <nav aria-label={t("admin.nav.label")}>
          <ul className="grid gap-0.5">
            {items.map((item) => {
              const on = isActive(item);
              const Icon = item.icon;
              return (
                <li key={item.key}>
                  <Link
                    href={item.href}
                    aria-current={on ? "page" : undefined}
                    onClick={onClose}
                    className={`flex h-11 items-center gap-3 rounded-[14px] px-3 text-[14.5px] font-semibold transition-colors ${
                      on ? "bg-primary text-primary-foreground" : "hover:bg-[var(--well)]"
                    }`}
                  >
                    <Icon aria-hidden="true" className={on ? "" : "text-muted"} />
                    {label(item)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="mt-2 grid gap-2 border-t border-border px-1.5 pb-1 pt-3">
          <Suspense>
            <LanguageSwitcher className="justify-center" />
          </Suspense>
          <button
            type="button"
            onClick={onSignOut}
            disabled={signingOut}
            className="flex h-11 items-center justify-center gap-2 rounded-full text-[14px] font-semibold text-danger hover:bg-danger-surface"
          >
            <FaArrowRightFromBracket aria-hidden="true" className="rtl:-scale-x-100" />
            {t("auth.logout")}
          </button>
        </div>
      </motion.div>
    </>
  );
}
