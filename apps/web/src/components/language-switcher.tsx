"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { LOCALES, LOCALE_INFO } from "@arya-hms/shared";
import { Link, usePathname } from "@/i18n/navigation";

/** Switches language by changing the URL (/fa → /ps → /en), keeping the current page. */
export function LanguageSwitcher({ className = "" }: { className?: string }) {
  const t = useTranslations("common");
  const current = useLocale();
  const pathname = usePathname();
  const search = useSearchParams().toString();

  return (
    <nav aria-label={t("language")} className={`glass-subtle flex items-center gap-1 rounded-full p-1 text-sm ${className}`}>
      {LOCALES.map((locale) => {
        const active = locale === current;
        return (
          <Link
            key={locale}
            href={search ? `${pathname}?${search}` : pathname}
            locale={locale}
            hrefLang={LOCALE_INFO[locale].htmlLang}
            lang={LOCALE_INFO[locale].htmlLang}
            aria-current={active ? "true" : undefined}
            className={`rounded-full px-3 py-1.5 font-medium transition-colors ${
              active ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground"
            }`}
          >
            {LOCALE_INFO[locale].nativeName}
          </Link>
        );
      })}
    </nav>
  );
}
