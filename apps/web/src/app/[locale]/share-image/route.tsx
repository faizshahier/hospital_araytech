import { ImageResponse } from "next/og";

/**
 * Default share image (1200×630) for WhatsApp/Facebook/X previews when the CMS has no share photo for a page.
 * Latin text only: the image renderer does not shape Arabic script reliably.
 */
export async function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "80px",
          background: "linear-gradient(135deg, #ecedfc 0%, #ecedfc 45%, #f3efc9 100%)",
          color: "#16175c",
          fontFamily: "sans-serif",
        }}
      >
        <svg width="96" height="96" viewBox="0 0 32 32">
          <g stroke="#4b2fe0" strokeWidth="5" strokeLinecap="round">
            <path d="M16 4v24" />
            <path d="M5.6 10l20.8 12" />
            <path d="M5.6 22l20.8-12" />
          </g>
        </svg>
        <div style={{ marginTop: 40, fontSize: 72, fontWeight: 700, lineHeight: 1.1 }}>Clinic & Hospital</div>
        <div style={{ marginTop: 20, fontSize: 36, color: "#4b2fe0" }}>Consultant Neurosurgeon · Brain &amp; Spine Surgeon</div>
        <div style={{ marginTop: 12, fontSize: 30, color: "#5d6080" }}>Rifah Medical Complex · Kabul, Afghanistan</div>
      </div>
    ),
    { width: 1200, height: 630, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
