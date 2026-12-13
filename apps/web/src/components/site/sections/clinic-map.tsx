"use client";

import { useState } from "react";
import { FaDiamondTurnRight, FaMapLocationDot } from "react-icons/fa6";

interface Props {
  query: string;
  lat: number | null;
  lng: number | null;
  zoom: number;
  directionsUrl: string;
  labels: { title: string; show: string; directions: string; note: string; iframeTitle: string };
}

/**
 * Map with directions. The Google map loads only after the visitor asks for it, so the page stays fast and no
 * third-party content (or cookies) is loaded without a click.
 */
export function ClinicMap({ query, lat, lng, zoom, directionsUrl, labels }: Props) {
  const [shown, setShown] = useState(false);
  const where = lat !== null && lng !== null ? `${lat},${lng}` : query;
  const embed = `https://maps.google.com/maps?q=${encodeURIComponent(where)}&z=${zoom}&output=embed`;
  const directions = directionsUrl || `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(where)}`;

  return (
    <div className="overflow-hidden rounded-3xl bg-white shadow-sm">
      <div className="relative aspect-[16/9] w-full bg-lavender-light">
        {shown ? (
          <iframe
            title={labels.iframeTitle}
            src={embed}
            className="absolute inset-0 h-full w-full border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
          />
        ) : (
          <div className="absolute inset-0 grid place-items-center bg-gradient-to-br from-lavender-light to-lavender/60 p-6 text-center">
            <div>
              <FaMapLocationDot aria-hidden="true" className="mx-auto text-4xl text-blue" />
              <button
                type="button"
                onClick={() => setShown(true)}
                className="mt-4 rounded-full bg-navy px-6 py-3 text-sm font-semibold text-white transition hover:bg-blue"
              >
                {labels.show}
              </button>
              <p className="mx-auto mt-3 max-w-sm text-xs text-navy/70">{labels.note}</p>
            </div>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 p-5">
        <p className="font-semibold">{labels.title}</p>
        <a
          href={directions}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-full border border-navy/15 px-4 py-2 text-sm font-semibold transition hover:border-blue hover:text-blue"
        >
          <FaDiamondTurnRight aria-hidden="true" className="rtl:-scale-x-100" /> {labels.directions}
        </a>
      </div>
    </div>
  );
}
