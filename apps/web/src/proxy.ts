import createIntlMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const intl = createIntlMiddleware(routing);

/** Set by the API on login (httpOnly). Its presence only decides which page to show; the API checks the real session. */
const SESSION_COOKIE = "dk_session";

export default function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const match = pathname.match(/^\/(fa|ps|en)\/admin(\/.*)?$/);
  if (match) {
    const locale = match[1]!;
    const rest = match[2] ?? "";
    const isLogin = rest === "/login" || rest.startsWith("/login/");
    const hasSession = request.cookies.has(SESSION_COOKIE);
    if (!isLogin && !hasSession) {
      const url = request.nextUrl.clone();
      url.pathname = `/${locale}/admin/login`;
      url.search = `?next=${encodeURIComponent(pathname + search)}`;
      return NextResponse.redirect(url);
    }
    if (isLogin && hasSession) {
      const url = request.nextUrl.clone();
      url.pathname = `/${locale}/admin`;
      url.search = "";
      return NextResponse.redirect(url);
    }
  }
  return intl(request);
}

export const config = {
  // Everything except API proxying, Next internals and files with an extension.
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
