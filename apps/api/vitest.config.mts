import { defineConfig } from "vitest/config";

export default defineConfig({
  // Nest dependency injection needs decorator metadata; Vite 8 compiles TypeScript with Oxc.
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  test: {
    include: ["test/unit/**/*.test.ts"],
    // Unit tests never connect anywhere; these only satisfy the startup config check.
    env: {
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://unit-tests-do-not-connect",
      REDIS_URL: "redis://unit-tests-do-not-connect",
      WEB_ORIGIN: "http://localhost:3200",
      JWT_ACCESS_SECRET: "unit-test-access-secret-0123456789abcdef",
      JWT_REFRESH_SECRET: "unit-test-refresh-secret-0123456789abcdef",
      FIELD_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
      NATIONAL_ID_HMAC_KEY: Buffer.alloc(32).toString("base64"),
      REVALIDATE_SECRET: "unit-test-revalidate-secret",
    },
  },
});
