/** Round badge with text spinning around "KZ" (legacy design). */
export function Badge({ text, rtl, className = "" }: { text: string; rtl: boolean; className?: string }) {
  return (
    <div
      className={`grid h-32 w-32 place-items-center rounded-full border border-white/60 bg-white/70 shadow-lg backdrop-blur ${className}`}
    >
      <svg viewBox="0 0 100 100" className="absolute h-28 w-28 motion-safe:animate-spin-slow" aria-hidden="true">
        <defs>
          <path id="badge-circle" d="M50,50 m-38,0 a38,38 0 1,1 76,0 a38,38 0 1,1 -76,0" />
        </defs>
        {/* direction="ltr": the text starts at the same point of the circle in every language. */}
        <text
          direction="ltr"
          className={`fill-navy font-semibold uppercase ${rtl ? "text-[8px]" : "text-[9.5px] tracking-[0.18em]"}`}
        >
          {/* Dari/Pashto text is shorter, so it is written twice to go all the way round. */}
          <textPath href="#badge-circle">{rtl ? `${text} ${text}` : text}</textPath>
        </text>
      </svg>
      <span className="text-2xl font-bold" aria-hidden="true">
        KZ
      </span>
    </div>
  );
}
