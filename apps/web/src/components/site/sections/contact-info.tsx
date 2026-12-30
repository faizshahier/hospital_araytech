import { getTranslations } from "next-intl/server";
import { FaLocationDot, FaPhone, FaRegClock, FaWhatsapp } from "react-icons/fa6";
import { formatDigits, formatPhone, type Locale, type PublicSite } from "@arya-hms/shared";
import { phoneDigits, type Content } from "@/lib/site";
import { ClinicMap } from "./clinic-map";

/** Saturday-first week, as used in Afghanistan. 0 = Sunday … 6 = Saturday. */
const WEEK = [6, 0, 1, 2, 3, 4, 5] as const;

export async function ContactInfo({ site, content, locale }: { site: PublicSite; content: Content; locale: Locale }) {
  const t = await getTranslations("contact");
  const { contact, openingHours, map, address } = site.settings;
  const digits = locale === "en" ? "latin" : "persian";
  const time = (v: string) => formatDigits(v, digits);
  const days = new Map(openingHours.days.map((d) => [d.weekday, d]));

  return (
    <section className="mx-auto max-w-6xl px-3 pt-6" aria-labelledby="contact-heading">
      <h1 id="contact-heading" className="sr-only">
        {t("heading")}
      </h1>
      <ul className="grid gap-4 sm:grid-cols-3">
        <li className="flex items-center gap-4 rounded-3xl bg-white p-6 shadow-sm">
          <span aria-hidden="true" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-lavender-light text-blue">
            <FaLocationDot />
          </span>
          <span>
            <b className="block font-semibold">{t("address")}</b>
            <span className="text-sm text-gray">{address}</span>
          </span>
        </li>
        <li className="flex items-center gap-4 rounded-3xl bg-white p-6 shadow-sm">
          <span aria-hidden="true" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-lavender-light text-blue">
            <FaPhone />
          </span>
          <span>
            <b className="block font-semibold">{content.phoneTitle}</b>
            {contact.phone ? (
              // dir="ltr" keeps the number in the right order in Dari and Pashto.
              <a href={`tel:+${phoneDigits(contact.phone)}`} dir="ltr" className="text-sm text-gray hover:text-blue">
                {formatPhone(contact.phone)}
              </a>
            ) : null}
            {contact.whatsapp ? (
              <a
                href={`https://wa.me/${phoneDigits(contact.whatsapp)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 flex items-center gap-1.5 text-sm text-gray hover:text-blue"
              >
                <FaWhatsapp aria-hidden="true" /> {t("whatsapp")}
              </a>
            ) : null}
          </span>
        </li>
        <li className="flex items-center gap-4 rounded-3xl bg-white p-6 shadow-sm">
          <span aria-hidden="true" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-lavender-light text-blue">
            <FaRegClock />
          </span>
          <span>
            <b className="block font-semibold">{content.hoursTitle}</b>
            <span className="text-sm text-gray">{openingHours.note ?? content.hoursText}</span>
          </span>
        </li>
      </ul>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <div className="rounded-3xl bg-white p-7 shadow-sm">
          <h2 className="text-lg font-semibold">{t("hoursHeading")}</h2>
          {openingHours.days.length ? (
            <table className="mt-4 w-full text-sm">
              <caption className="sr-only">{t("hoursHeading")}</caption>
              <tbody>
                {WEEK.map((wd) => {
                  const day = days.get(wd);
                  const closed = !day || day.closed || !day.open || !day.close;
                  return (
                    <tr key={wd} className="border-b border-navy/10 last:border-0">
                      <th scope="row" className="py-2.5 text-start font-medium">
                        {t(`weekdays.${wd}` as "weekdays.0")}
                      </th>
                      <td className={`py-2.5 text-end ${closed ? "text-gray" : ""}`}>
                        {closed ? t("closed") : <span dir="ltr">{`${time(day.open!)} – ${time(day.close!)}`}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="mt-4 text-sm text-gray">{openingHours.note ?? content.hoursText}</p>
          )}
          <p className="mt-6 text-xs text-gray">{t("emergency")}</p>
        </div>
        <ClinicMap
          query={map.query}
          lat={map.lat}
          lng={map.lng}
          zoom={map.zoom}
          directionsUrl={map.directionsUrl}
          labels={{
            title: address,
            show: t("map.show"),
            directions: t("map.directions"),
            note: t("map.note"),
            iframeTitle: t("map.iframeTitle"),
          }}
        />
      </div>
    </section>
  );
}
