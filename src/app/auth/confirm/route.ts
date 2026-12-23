import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath, sessionClient } from "@/server/db/session";
import { siteUrl } from "@/site";

export const dynamic = "force-dynamic";

/** Where the emailed sign-in link lands. Exchanges its one-time code for a session cookie. */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const next = safeNextPath(params.get("next"));
  const failed = new URL(`/login?error=link&next=${encodeURIComponent(next)}`, siteUrl());
  const db = await sessionClient();
  if (!db) return NextResponse.redirect(failed);

  // Only the PKCE code is accepted: it is bound to the browser that asked for the link, so a link
  // sent by someone else cannot sign this visitor into their account.
  const code = params.get("code");
  const { error } = code ? await db.auth.exchangeCodeForSession(code) : { error: new Error("missing code") };
  return NextResponse.redirect(error ? failed : new URL(next, siteUrl()));
}
