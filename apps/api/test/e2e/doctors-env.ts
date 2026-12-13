/** Imported first by doctors.e2e.test.ts: points the public site at this run's own clinic before the app loads. */
import { randomUUID } from "node:crypto";

export const run = randomUUID().slice(0, 8);
process.env.PUBLIC_CLINIC_SLUG = `e2e-doctors-${run}`;
