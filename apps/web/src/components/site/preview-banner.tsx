"use client";

import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { FaEye } from "react-icons/fa6";

/** Shown on every page while an editor previews unpublished changes. */
export function PreviewBanner({ locale }: { locale: string }) {
  const t = useTranslations("cms");
  const pathname = usePathname();
  return (
    <div role="status" className="sticky top-0 z-[60] flex flex-wrap items-center justify-center gap-3 bg-amber-300 px-4 py-2 text-sm font-medium text-navy">
      <FaEye aria-hidden="true" />
      <span>{t("previewBanner")}</span>
      <a href={`/${locale}/admin/website`} className="underline underline-offset-4">
        {t("backToCms")}
      </a>
      <a href={`/api/preview/exit?path=${encodeURIComponent(pathname)}`} className="rounded-full bg-navy px-3 py-1 text-white">
        {t("exitPreview")}
      </a>
    </div>
  );
}
