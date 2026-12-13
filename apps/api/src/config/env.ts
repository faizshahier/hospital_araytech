import path from "node:path";
import { z } from "zod";

// In development, read the monorepo root .env. Variables already set in the shell win.
if (process.env.NODE_ENV !== "production") {
  try {
    process.loadEnvFile(path.resolve(__dirname, "../../../../.env"));
  } catch {
    /* no .env file */
  }
}

const bool = z.enum(["true", "false"]).transform((v) => v === "true");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  /** Comma-separated list of allowed browser origins (the website domain only). */
  WEB_ORIGIN: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  /** Pepper for hashing refresh tokens at rest. */
  JWT_REFRESH_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().default(15 * 60),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().default(30),
  COOKIE_SECURE: bool.default(false),
  COOKIE_DOMAIN: z.string().optional(),
  FIELD_ENCRYPTION_KEY: z.string().min(1),
  NATIONAL_ID_HMAC_KEY: z.string().min(1),
  REVALIDATE_SECRET: z.string().min(16),
  LOGIN_MAX_FAILURES: z.coerce.number().int().default(5),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().default(15),
  /** Requests per minute per IP on /auth/login. */
  LOGIN_RATE_LIMIT: z.coerce.number().int().default(10),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().default(300),
  /** Website booking requests allowed per IP per 10 minutes. */
  BOOKING_RATE_LIMIT: z.coerce.number().int().default(5),
  /** Clinic whose content the public website shows (one clinic today; domain mapping later). */
  PUBLIC_CLINIC_SLUG: z.string().default("dockter-clinic"),
  /** Base URL where public media files are served (CDN or the public bucket). */
  PUBLIC_MEDIA_BASE_URL: z.string().default("http://localhost:4000/api/v1/public/media"),
  /** S3-compatible storage for uploads (private bucket). */
  S3_ENDPOINT: z.string().default("http://localhost:9010"),
  S3_REGION: z.string().default("us-east-1"),
  S3_ACCESS_KEY: z.string().default("dockter"),
  S3_SECRET_KEY: z.string().default("dockter-secret"),
  S3_BUCKET: z.string().default("uploads"),
  /** Address browsers use for signed download links of private files (defaults to S3_ENDPOINT). */
  S3_PUBLIC_ENDPOINT: z.string().optional(),
  /** Where the API reaches the web app to refresh the website after a publish (server to server). */
  WEB_INTERNAL_URL: z.string().default("http://localhost:3000"),
  /** Chrome/Chromium/Edge for server-side PDFs; found automatically when unset. */
  CHROME_PATH: z.string().optional(),
  /** "off" stops this process from running report exports (e.g. a second API instance). */
  EXPORT_WORKER: z.enum(["on", "off"]).default("on"),
  /** Server errors (5xx) are posted here as JSON — error type and route only, never request data. */
  ERROR_WEBHOOK_URL: z.url().optional().or(z.literal("").transform(() => undefined)),
  /** Seconds the public site content stays in the Redis cache. */
  PUBLIC_CACHE_SECONDS: z.coerce.number().int().default(300),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  if (parsed.data.NODE_ENV === "production" && !parsed.data.COOKIE_SECURE) {
    throw new Error("COOKIE_SECURE must be true in production");
  }
  return parsed.data;
}

export const env: Env = loadEnv();
export const webOrigins = (): string[] => env.WEB_ORIGIN.split(",").map((o) => o.trim()).filter(Boolean);
