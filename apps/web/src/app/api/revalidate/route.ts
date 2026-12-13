import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { SITE_TAG } from "@/lib/site";

/**
 * On-demand revalidation, called by the API after a CMS publish:
 *   POST /api/revalidate   header x-revalidate-secret: <REVALIDATE_SECRET>
 * The website then shows the new content within seconds.
 */
function secretMatches(given: string | null): boolean {
  const expected = process.env.REVALIDATE_SECRET;
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  if (!secretMatches(request.headers.get("x-revalidate-secret"))) {
    return NextResponse.json({ success: false, error: { code: "FORBIDDEN", message: "errors.forbidden" } }, { status: 403 });
  }
  // Expire immediately (not stale-while-revalidate): the very next visitor gets the published content.
  revalidateTag(SITE_TAG, { expire: 0 });
  return NextResponse.json({ success: true, data: { revalidated: [SITE_TAG], at: new Date().toISOString() } });
}
