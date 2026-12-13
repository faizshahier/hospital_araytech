import { Logger } from "@nestjs/common";
import { env } from "../config/env";

const lastSent = new Map<string, number>();
const logger = new Logger("ErrorReporter");

/**
 * Error tracking without a vendor SDK: every server error (5xx) is posted as JSON to ERROR_WEBHOOK_URL (a Slack /
 * Discord / Better Stack / GlitchTip-style incoming webhook). Only the error type, message, route and request id
 * are sent — never request bodies, query strings or user data (they may hold medical information).
 * The same error on the same route is reported at most once a minute so an outage does not flood the channel.
 */
export function reportServerError(err: Error, ctx: { method: string; route: string; requestId?: string | null; status: number }) {
  const url = env.ERROR_WEBHOOK_URL;
  if (!url) return;
  const key = `${ctx.method} ${ctx.route} ${err.name}`;
  const now = Date.now();
  if ((lastSent.get(key) ?? 0) > now - 60_000) return;
  lastSent.set(key, now);
  const text = `🚨 ${env.NODE_ENV} API ${ctx.status} — ${err.name}: ${err.message.slice(0, 300)} (${ctx.method} ${ctx.route}${ctx.requestId ? `, request ${ctx.requestId}` : ""})`;
  void fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    // "text" is understood by Slack/Mattermost/Better Stack; "content" by Discord.
    body: JSON.stringify({ text, content: text, error: err.name, message: err.message.slice(0, 500), route: ctx.route, method: ctx.method, status: ctx.status, requestId: ctx.requestId, at: new Date(now).toISOString() }),
    signal: AbortSignal.timeout(5000),
  }).catch((e: unknown) => logger.warn(`Could not report error: ${(e as Error).message}`));
}
