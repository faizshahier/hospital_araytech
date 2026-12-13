import { execSync } from "node:child_process";
import path from "node:path";

/** Apply migrations to the test database (TEST_DATABASE_URL) before the e2e suite. */
export default function setup() {
  try {
    process.loadEnvFile(path.resolve(__dirname, "../../../../.env"));
  } catch {
    /* CI */
  }
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set");
  execSync("npx prisma migrate deploy", {
    cwd: path.resolve(__dirname, "../../../../packages/db"),
    env: { ...process.env, DATABASE_URL: url },
    stdio: "inherit",
  });
}
