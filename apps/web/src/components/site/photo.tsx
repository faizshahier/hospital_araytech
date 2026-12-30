import Image from "next/image";
import type { PublicMedia } from "@arya-hms/shared";

interface Props {
  media?: PublicMedia | null;
  className?: string;
  /** Load first (hero image). */
  priority?: boolean;
  sizes?: string;
}

/**
 * A photo from the CMS media library (next/image, alt text in the page language), or — while the clinic
 * has not placed one yet — a decorative brand gradient.
 */
export function Photo({ media, className = "", priority = false, sizes = "(min-width: 1024px) 50vw, 100vw" }: Props) {
  if (media) {
    return (
      <div className={`relative overflow-hidden bg-lavender-light ${className}`}>
        <Image src={media.url} alt={media.alt} fill sizes={sizes} priority={priority} className="object-cover" />
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className={`relative overflow-hidden bg-gradient-to-br from-lavender-light via-lavender/70 to-blue/50 ${className}`}
    >
      <div className="absolute -end-10 -top-10 h-2/3 w-2/3 rounded-full bg-white/30 blur-3xl" />
      <div className="absolute -bottom-16 -start-10 h-2/3 w-2/3 rounded-full bg-navy/20 blur-3xl" />
      <svg viewBox="0 0 32 32" className="absolute inset-0 m-auto h-1/3 w-1/3 opacity-25">
        <g stroke="white" strokeWidth="4" strokeLinecap="round">
          <path d="M16 4v24" />
          <path d="M5.6 10l20.8 12" />
          <path d="M5.6 22l20.8-12" />
        </g>
      </svg>
    </div>
  );
}
