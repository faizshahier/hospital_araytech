import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@arya-hms/shared";
import { SiteFooter } from "@/components/site/footer";
import { SiteHeader } from "@/components/site/header";
import { JsonLd } from "@/components/site/json-ld";
import { MotionProvider } from "@/components/site/motion";
import { PreviewBanner } from "@/components/site/preview-banner";
import { getSite, isPreview, type Content } from "@/lib/site";
import { clinicJsonLd } from "@/lib/seo";

export default async function SiteLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const [site, t, preview] = await Promise.all([getSite(locale as Locale), getTranslations("common"), isPreview()]);
  const doctor = (site.globals.doctor ?? {}) as Content;

  return (
    <div className="theme-site min-h-dvh">
      {preview ? <PreviewBanner locale={locale} /> : null}
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:shadow"
      >
        {t("skipToContent")}
      </a>
      <JsonLd data={clinicJsonLd(site, locale as Locale)} />
      <MotionProvider>
        <SiteHeader shortName={String(doctor.shortName ?? "")} />
        <main id="content" tabIndex={-1} className="outline-none">
          {children}
        </main>
      </MotionProvider>
      <SiteFooter site={site} />
    </div>
  );
}
