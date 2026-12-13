import type { routing } from "./src/i18n/routing";
import type messages from "./messages/en.json";

// Typed translation keys: a missing or misspelled key is a type error.
declare module "next-intl" {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof messages;
  }
}
