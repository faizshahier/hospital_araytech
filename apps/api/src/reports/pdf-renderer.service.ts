import { existsSync } from "node:fs";
import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import puppeteer from "puppeteer-core";
import { AppError } from "../common/app-error";
import { ACCESS_COOKIE, SESSION_COOKIE } from "../auth/cookies";
import { SessionService } from "../auth/session.service";
import { env } from "../config/env";

/** Where Chrome/Chromium/Edge usually lives (CHROME_PATH wins). In Docker the image installs chromium. */
const CANDIDATES = [
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];

export interface RenderAs {
  id: string;
  clinicId: string;
  sessionId: string;
}

/**
 * Server-side PDF (Part C2): a headless browser opens the web app's own print page — the same HTML, CSS and
 * embedded Vazirmatn font the user sees — signed in as the requesting user with a short-lived access token
 * for that user's existing session. So the PDF matches the screen and the paper print exactly.
 */
@Injectable()
export class PdfRenderer {
  private readonly logger = new Logger(PdfRenderer.name);

  constructor(private readonly sessions: SessionService) {}

  executable(): string | null {
    if (env.CHROME_PATH) return existsSync(env.CHROME_PATH) ? env.CHROME_PATH : null;
    return CANDIDATES.find((p) => existsSync(p)) ?? null;
  }

  /** `rollWidthMm`: a receipt roll (thermal printer) — that width, and exactly as tall as the printed content. */
  async render(path: string, as: RenderAs, opts: { rollWidthMm?: number } = {}): Promise<Buffer> {
    const executablePath = this.executable();
    if (!executablePath) throw new AppError("PDF_UNAVAILABLE", HttpStatus.SERVICE_UNAVAILABLE);
    const token = await this.sessions.signAccessToken({ sub: as.id, cid: as.clinicId, sid: as.sessionId });
    const origin = new URL(env.WEB_INTERNAL_URL);
    const browser = await puppeteer.launch({
      executablePath,
      headless: true,
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--disable-gpu"],
    });
    try {
      await browser.setCookie(
        { name: ACCESS_COOKIE, value: token, domain: origin.hostname, path: "/", httpOnly: true },
        { name: SESSION_COOKIE, value: "1", domain: origin.hostname, path: "/" },
      );
      const page = await browser.newPage();
      await page.emulateMediaType("print");
      const res = await page.goto(`${origin.origin}${path}`, { waitUntil: "networkidle0", timeout: 60_000 });
      if (!res || res.status() >= 400) throw new Error(`print page answered ${res?.status() ?? "nothing"}`);
      await page.waitForSelector("[data-print-ready], [data-print-error]", { timeout: 45_000 });
      if (await page.$("[data-print-error]")) throw new Error("print page could not load its data");
      await page.evaluate("document.fonts.ready.then(() => true)");
      if (opts.rollWidthMm) {
        const px = Number(await page.evaluate("Math.ceil(document.querySelector('[data-print-ready] article')?.getBoundingClientRect().height ?? 600)"));
        return Buffer.from(
          await page.pdf({
            printBackground: true,
            preferCSSPageSize: false,
            width: `${opts.rollWidthMm}mm`,
            height: `${px + 40}px`,
            margin: { top: "4mm", bottom: "4mm", left: "4mm", right: "4mm" },
          }),
        );
      }
      return Buffer.from(await page.pdf({ printBackground: true, preferCSSPageSize: true }));
    } catch (err) {
      this.logger.warn(`PDF render of ${path} failed: ${(err as Error).message}`);
      throw err instanceof AppError ? err : new AppError("PDF_FAILED", HttpStatus.BAD_GATEWAY);
    } finally {
      await browser.close().catch(() => undefined);
    }
  }
}
