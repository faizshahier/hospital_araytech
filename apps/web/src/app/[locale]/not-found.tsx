import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export default async function NotFound() {
  const t = await getTranslations("notFound");
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-sm font-semibold text-primary">{t("tag")}</p>
      <h1 className="text-3xl font-semibold">{t("title")}</h1>
      <p className="text-muted">{t("text")}</p>
      <Link href="/" className="mt-4 rounded-full bg-foreground px-6 py-3 text-sm font-semibold text-background hover:bg-primary hover:text-primary-foreground">
        {t("back")}
      </Link>
    </main>
  );
}
