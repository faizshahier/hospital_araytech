import path from "node:path";
import { defineConfig } from "vitest/config";

try {
  process.loadEnvFile(path.resolve(import.meta.dirname, "../../.env"));
} catch {
  /* CI passes env vars directly */
}

export default defineConfig({
  // Nest dependency injection needs decorator metadata; Vite 8 compiles TypeScript with Oxc.
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  test: {
    include: ["test/e2e/**/*.e2e.test.ts"],
    globalSetup: ["test/e2e/global-setup.ts"],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    // The app under test talks to the TEST database only.
    env: {
      NODE_ENV: "test",
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
      LOG_LEVEL: "silent",
      LOGIN_RATE_LIMIT: "1000",
      RATE_LIMIT_PER_MINUTE: "10000",
      BOOKING_RATE_LIMIT: "1000",
    },
  },
});
