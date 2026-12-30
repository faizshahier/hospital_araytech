import { defineRouting } from "next-intl/routing";
import { DEFAULT_LOCALE, LOCALES } from "@arya-hms/shared";

/** Every language has its own URL: /fa (default), /ps, /en. "/" redirects to the visitor's best match. */
export const routing = defineRouting({
  locales: [...LOCALES],
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: "always",
  localeCookie: { name: "dk_locale", maxAge: 60 * 60 * 24 * 365 },
});
