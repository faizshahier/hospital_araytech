import { getTranslations } from "next-intl/server";
import { FaAsterisk, FaFacebookF, FaInstagram, FaPhone, FaWhatsapp, FaYoutube } from "react-icons/fa6";
import type { PublicSite } from "@arya-hms/shared";
import { Link } from "@/i18n/navigation";
import { phoneDigits, type Content } from "@/lib/site";
import { SITE_LINKS } from "./site-links";

export async function SiteFooter({ site }: { site: PublicSite }) {
  const t = await getTranslations("nav");
  const doctor = (site.globals.doctor ?? {}) as Content;
  const footer = (site.globals.footer ?? {}) as Content;
  const { contact, social } = site.settings;

  // Icon-only links get an accessible name; links without an address are hidden.
  const links = [
    { icon: FaPhone, href: contact.phone ? `tel:+${phoneDigits(contact.phone)}` : "", label: footer.call },
    { icon: FaWhatsapp, href: contact.whatsapp ? `https://wa.me/${phoneDigits(contact.whatsapp)}` : "", label: footer.whatsapp },
    { icon: FaFacebookF, href: social.facebook, label: footer.facebook },
    { icon: FaInstagram, href: social.instagram, label: "Instagram" },
    { icon: FaYoutube, href: social.youtube, label: "YouTube" },
  ].filter((l) => l.href);

  return (
    <footer className="mx-auto mt-6 max-w-6xl rounded-t-[2rem] bg-navy px-6 pb-8 pt-14 text-sm text-white/70 sm:px-14">
      <div className="grid gap-10 md:grid-cols-3">
        <div>
          <p className="flex items-center gap-2 text-lg font-bold text-white">
            <FaAsterisk aria-hidden="true" className="text-lavender" /> {doctor.name}
          </p>
          <p className="mt-3">
            {doctor.title} · {doctor.specialty}
            <br />
            {site.settings.address}
          </p>
        </div>
        <nav aria-label={t("footer")} className="flex flex-col gap-2">
          {SITE_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="transition-colors hover:text-white">
              {t(link.key)}
            </Link>
          ))}
        </nav>
        <div className="flex gap-3 md:justify-end">
          {links.map((l) => (
            <a
              key={l.href}
              href={l.href}
              aria-label={l.label}
              {...(l.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-blue"
            >
              <l.icon aria-hidden="true" />
            </a>
          ))}
        </div>
      </div>
      <p className="mt-12 border-t border-white/10 pt-6 text-center text-xs">
        {footer.disclaimer} © {new Date().getFullYear()} {doctor.name}
      </p>
    </footer>
  );
}
