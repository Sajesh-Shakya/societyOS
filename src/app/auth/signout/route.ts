import { NextResponse, type NextRequest } from "next/server";
import { sessionClient } from "@/server/db/session";
import { siteUrl } from "@/site";

export async function POST(req: NextRequest) {
  // A cross-site form must not be able to sign the visitor out.
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return new NextResponse(null, { status: 403 });
  const db = await sessionClient();
  await db?.auth.signOut();
  return NextResponse.redirect(new URL("/", siteUrl()), { status: 303 });
}
