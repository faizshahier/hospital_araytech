/** Imported first by cms.e2e.test.ts: this run's own public clinic, set before the app loads. */
import { randomUUID } from "node:crypto";

export const run = randomUUID().slice(0, 8);
process.env.PUBLIC_CLINIC_SLUG = `e2e-cms-${run}`;
// No web app runs during tests: the refresh call after a publish fails fast and is only logged.
process.env.WEB_INTERNAL_URL = "http://127.0.0.1:9";
