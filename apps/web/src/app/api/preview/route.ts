import { draftMode } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

const API_URL = process.env.API_URL ?? "http://localhost:4200";

/** Only paths of this website (no open redirect): /fa, /ps/about, /en/services/x … */
function safePath(raw: string | null): string {
  return raw && /^\/(fa|ps|en)(\/[a-z0-9\-/]*)?$/.test(raw) ? raw : "/fa";
}

/**
 * Turn on preview (Next.js draft mode) for a signed-in CMS editor, then open the page.
 * The session cookies are checked against the API; people without cms.edit are refused.
 */
export async function GET(request: NextRequest) {
  const path = safePath(request.nextUrl.searchParams.get("path"));
  const cookie = request.headers.get("cookie") ?? "";
  const res = await fetch(`${API_URL}/api/v1/auth/me`, { headers: { cookie }, cache: "no-store" }).catch(() => null);
  const body = res?.ok ? ((await res.json()) as { data?: { permissions?: string[] } }) : null;
  if (!body?.data?.permissions?.includes("cms.edit")) {
    const locale = path.split("/")[1] ?? "fa";
    return NextResponse.redirect(new URL(`/${locale}/admin/login?next=${encodeURIComponent(`/${locale}/admin/website`)}`, request.url));
  }
  (await draftMode()).enable();
  return NextResponse.redirect(new URL(path, request.url));
}
