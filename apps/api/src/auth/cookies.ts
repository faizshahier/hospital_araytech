import type { CookieOptions, Response } from "express";
import { env } from "../config/env";

export const ACCESS_COOKIE = "dk_access";
export const REFRESH_COOKIE = "dk_refresh";
/** Non-secret marker read by the web middleware to decide whether to show /admin or the login page. */
export const SESSION_COOKIE = "dk_session";

/** The refresh token is only ever sent to the auth endpoints. */
export const REFRESH_COOKIE_PATH = "/api/v1/auth";

const base = (): CookieOptions => ({
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: "lax",
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
});

export function setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
  const refreshMaxAge = env.REFRESH_TOKEN_TTL_DAYS * 86_400_000;
  res.cookie(ACCESS_COOKIE, accessToken, { ...base(), path: "/", maxAge: env.ACCESS_TOKEN_TTL_SECONDS * 1000 });
  res.cookie(REFRESH_COOKIE, refreshToken, { ...base(), path: REFRESH_COOKIE_PATH, maxAge: refreshMaxAge });
  res.cookie(SESSION_COOKIE, "1", { ...base(), path: "/", maxAge: refreshMaxAge });
}

export function clearAuthCookies(res: Response) {
  res.clearCookie(ACCESS_COOKIE, { ...base(), path: "/" });
  res.clearCookie(REFRESH_COOKIE, { ...base(), path: REFRESH_COOKIE_PATH });
  res.clearCookie(SESSION_COOKIE, { ...base(), path: "/" });
}
