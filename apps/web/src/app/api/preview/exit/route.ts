import { draftMode } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

/** Leave preview mode and go back to the published page. */
export async function GET(request: NextRequest) {
  (await draftMode()).disable();
  const raw = request.nextUrl.searchParams.get("path");
  const path = raw && /^\/(fa|ps|en)(\/[a-z0-9\-/]*)?$/.test(raw) ? raw : "/fa";
  return NextResponse.redirect(new URL(path, request.url));
}
