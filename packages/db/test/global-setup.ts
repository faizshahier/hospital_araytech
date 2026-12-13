import { execSync } from "node:child_process";
import path from "node:path";

/** Apply all migrations to the test database before the integration tests run. */
export default function setup() {
  try {
    process.loadEnvFile(path.resolve(__dirname, "../../../.env"));
  } catch {
    /* CI passes env vars directly */
  }
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set");
  execSync("npx prisma migrate deploy", {
    cwd: path.resolve(__dirname, ".."),
    env: { ...process.env, DATABASE_URL: url },
    stdio: "inherit",
  });
}
