import path from "node:path";
import { defineConfig, env } from "prisma/config";

// Prisma 7 no longer reads .env by itself. Load the monorepo root .env when it exists
// (CI and production pass real environment variables instead).
try {
  process.loadEnvFile(path.resolve(process.cwd(), "../../.env"));
} catch {
  /* no .env file — fine */
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed/index.ts",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
