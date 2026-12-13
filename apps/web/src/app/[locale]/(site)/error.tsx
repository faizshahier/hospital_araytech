"use client";

import { useTranslations } from "next-intl";

/** Shown when the website content cannot be loaded (for example the API is down). */
export default function SiteError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("siteError");
  return (
    <section className="panel text-center" role="alert">
      <h1 className="heading">{t("title")}</h1>
      <p className="mt-4 text-gray">{t("text")}</p>
      <button
        type="button"
        onClick={reset}
        className="mt-10 rounded-full bg-navy px-6 py-3 text-sm font-semibold text-white transition hover:bg-blue"
      >
        {t("retry")}
      </button>
    </section>
  );
}
