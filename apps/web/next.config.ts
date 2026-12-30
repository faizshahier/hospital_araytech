import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Development: share the monorepo root .env (API_URL, SITE_URL, REVALIDATE_SECRET…). Real environments set variables directly.
try {
  process.loadEnvFile(path.resolve(__dirname, "../../.env"));
} catch {
  /* no .env file */
}

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

/** Where CMS images are served from (must match the API PUBLIC_MEDIA_BASE_URL). */
const MEDIA_BASE = new URL(process.env.PUBLIC_MEDIA_BASE_URL ?? "http://localhost:4200/api/v1/public/media");

/** Where the NestJS API listens. The browser never calls it directly: /api/v1/* is proxied, so auth cookies stay first-party. */
const API_URL = process.env.API_URL ?? "http://localhost:4200";

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Docker images use the self-contained server (NEXT_OUTPUT=standalone); local dev and Vercel use the default.
  ...(process.env.NEXT_OUTPUT === "standalone" ? { output: "standalone" as const } : {}),
  outputFileTracingRoot: path.resolve(__dirname, "../.."),
  images: {
    formats: ["image/avif", "image/webp"],
    // Next refuses to optimise images from private addresses (SSRF guard). Only local development serves media
    // from localhost; remotePatterns below still limits it to the API's media path. Production uses the public domain.
    dangerouslyAllowLocalIP: ["localhost", "127.0.0.1", "[::1]"].includes(MEDIA_BASE.hostname),
    remotePatterns: [
      {
        protocol: MEDIA_BASE.protocol.replace(":", "") as "http" | "https",
        hostname: MEDIA_BASE.hostname,
        port: MEDIA_BASE.port,
        pathname: `${MEDIA_BASE.pathname.replace(/\/$/, "")}/**`,
      },
    ],
  },
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: `${API_URL}/api/v1/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default withNextIntl(config);
