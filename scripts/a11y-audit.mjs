#!/usr/bin/env node
/**
 * Accessibility audit (WCAG 2.1 A/AA rules of axe-core) of the public site and every admin screen, in Dari, Pashto
 * and English, in light and dark mode. Runs against a running web app (dev or production build):
 *
 *   A11Y_BASE_URL=http://localhost:3200 A11Y_EMAIL=admin@arya-hms.local SEED_USER_PASSWORD=… pnpm a11y
 *
 * Exits with code 1 when any serious or critical violation is found. CHROME_PATH picks the browser (auto-detected).
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import puppeteer from "puppeteer-core";

const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const BASE = (process.env.A11Y_BASE_URL ?? "http://localhost:3200").replace(/\/$/, "");
const EMAIL = process.env.A11Y_EMAIL ?? "admin@arya-hms.local";
const PASSWORD = process.env.SEED_USER_PASSWORD;
const LOCALES = (process.env.A11Y_LOCALES ?? "fa,ps,en").split(",");
const SCHEMES = (process.env.A11Y_SCHEMES ?? "light,dark").split(",");

const PUBLIC = ["", "/about", "/services", "/contact", "/admin/login"];
const ADMIN = ["/admin", "/admin/patients", "/admin/appointments", "/admin/medical", "/admin/billing", "/admin/reports", "/admin/website", "/admin/users", "/admin/settings"];

const browsers = [
  process.env.CHROME_PATH,
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].filter(Boolean);
const executablePath = browsers.find((p) => existsSync(p));
if (!executablePath) {
  console.error("No Chrome/Chromium/Edge found — set CHROME_PATH.");
  process.exit(2);
}

const browser = await puppeteer.launch({ executablePath, headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });

async function audit(url, scheme) {
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
  await page.goto(url, { waitUntil: "networkidle0", timeout: 60_000 });
  await new Promise((r) => setTimeout(r, 400)); // let entrance animations settle before contrast checks
  await page.addScriptTag({ content: AXE });
  return page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    const r = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, resultTypes: ["violations"] });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, target: String(v.nodes[0]?.target?.[0] ?? "") }));
  });
}

let serious = 0;
const report = [];
for (const locale of LOCALES) {
  for (const scheme of SCHEMES) {
    for (const path of PUBLIC) report.push({ url: `/${locale}${path}`, scheme, violations: await audit(`${BASE}/${locale}${path}`, scheme) });
  }
}
if (PASSWORD) {
  await page.goto(`${BASE}/en/admin/login`, { waitUntil: "networkidle0" });
  const status = await page.evaluate(
    async (email, password) => (await fetch("/api/v1/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) })).status,
    EMAIL,
    PASSWORD,
  );
  if (status !== 200) console.warn(`Sign-in for the admin pages failed (${status}); admin pages skipped.`);
  else
    for (const locale of LOCALES)
      for (const scheme of SCHEMES)
        for (const path of ADMIN) report.push({ url: `/${locale}${path}`, scheme, violations: await audit(`${BASE}/${locale}${path}`, scheme) });
} else {
  console.warn("SEED_USER_PASSWORD not set: admin pages skipped.");
}
await browser.close();

for (const r of report) {
  if (!r.violations.length) continue;
  console.log(`\n${r.url} (${r.scheme})`);
  for (const v of r.violations) {
    if (v.impact === "serious" || v.impact === "critical") serious += 1;
    console.log(`  [${v.impact}] ${v.id} ×${v.nodes} — ${v.help}  e.g. ${v.target}`);
  }
}
const clean = report.filter((r) => !r.violations.length).length;
console.log(`\n${report.length} page views audited, ${clean} without violations, ${serious} serious/critical findings.`);
process.exit(serious ? 1 : 0);
