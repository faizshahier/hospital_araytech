"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";
import { formatDate, type DigitStyle, type Locale } from "@arya-hms/shared";
import { useMe, useUpdatePreferences } from "@/lib/api/auth";
import { DashboardPanels } from "@/components/admin/dashboard/dashboard-panels";
import { RiseTitle } from "@/components/admin/ui/rise-title";
import { useRuntimeMessage } from "@/lib/use-message";

export function DashboardHome() {
  const t = useTranslations("admin");
  const tRoles = useTranslations("roles");
  const tGroups = useTranslations("permissionGroups");
  const message = useRuntimeMessage();
  const locale = useLocale() as Locale;
  const { data: user } = useMe();
  const prefs = useUpdatePreferences();

  const today = useMemo(
    () => (user ? formatDate(new Date(), locale, { style: "long", digits: user.digitStyle }) : ""),
    [user, locale],
  );

  const grouped = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const p of user?.permissions ?? []) {
      const [group = p] = p.split(".");
      groups.set(group, [...(groups.get(group) ?? []), p]);
    }
    return [...groups.entries()];
  }, [user]);

  if (!user) return null;

  const setDigits = (digitStyle: DigitStyle) => prefs.mutate({ digitStyle });

  return (
    <div className="flex flex-col gap-4">
      {/* Page head: the welcome title and today's date in a mint pill */}
      <div className="mb-1 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <RiseTitle text={t("welcome", { name: user.fullName })} />
          <p className="mt-1.5 max-w-2xl text-[14px] text-muted">{t("intro")}</p>
        </div>
        <p className="inline-flex h-[34px] items-center gap-2 rounded-full bg-[var(--tile-mint)] pe-[13px] ps-3 text-[13px] font-semibold text-[#16175c]">
          <span className="ping relative h-[7px] w-[7px] rounded-full bg-current" aria-hidden="true" />
          <span className="font-medium">{t("today")}:</span>
          <time dateTime={new Date().toISOString()}>{today}</time>
        </p>
      </div>

      <DashboardPanels />

      <h2 className="pt-3 text-[17px] font-semibold tracking-[-0.01em]">{t("yourAccount")}</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="glass rounded-[22px] p-5 sm:p-6" aria-labelledby="roles-heading">
          <h3 id="roles-heading" className="text-[15px] font-semibold">
            {t("yourRoles")}
          </h3>
          <ul className="mt-4 flex flex-wrap gap-2">
            {user.roles.map((role) => (
              <li key={role.id} className="rounded-full bg-[var(--tile-sky)] px-3 py-1 text-[13px] font-semibold text-[#16175c]">
                {tRoles.has(role.key as "doctor") ? tRoles(role.key as "doctor") : role.name}
              </li>
            ))}
          </ul>
        </section>

        <section className="glass rounded-[22px] p-5 sm:p-6" aria-labelledby="prefs-heading">
          <h3 id="prefs-heading" className="text-[15px] font-semibold">
            {t("preferences")}
          </h3>
          <fieldset className="mt-4">
            <legend className="text-[12.5px] font-semibold text-muted">{t("digits")}</legend>
            <div className="well mt-2 inline-flex gap-0.5 rounded-full p-[3px]">
              {(["latin", "persian"] as const).map((style) => (
                <button
                  key={style}
                  onClick={() => setDigits(style)}
                  aria-pressed={user.digitStyle === style}
                  disabled={prefs.isPending}
                  className={`h-8 rounded-full px-3.5 text-[13px] font-semibold transition-colors ${
                    user.digitStyle === style ? "bg-surface text-foreground shadow-[0_2px_8px_rgb(22_23_92/0.1)] dark:bg-white/15" : "text-muted hover:text-foreground"
                  }`}
                >
                  {style === "latin" ? t("digitsLatin") : t("digitsPersian")}
                </button>
              ))}
            </div>
            {prefs.error ? (
              <p role="alert" className="mt-2 text-sm text-danger">
                {message(prefs.error)}
              </p>
            ) : null}
          </fieldset>
        </section>
      </div>

      <details className="glass rounded-[22px] p-5 sm:p-6">
        <summary id="perm-heading" className="cursor-pointer text-[15px] font-semibold">
          {t("yourPermissions", { count: user.permissions.length })}
        </summary>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {grouped.map(([group, keys]) => (
            <div key={group}>
              <dt className="text-xs font-semibold text-muted">{tGroups.has(group as "cms") ? tGroups(group as "cms") : group}</dt>
              <dd className="mt-1 flex flex-wrap gap-1.5">
                {keys.map((k) => (
                  <code key={k} dir="ltr" className="well rounded-md px-2 py-0.5 text-xs">
                    {k}
                  </code>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}
