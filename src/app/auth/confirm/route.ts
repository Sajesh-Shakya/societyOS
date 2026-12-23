import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath, sessionClient } from "@/server/db/session";
import { siteUrl } from "@/site";

export const dynamic = "force-dynamic";

const OTP_TYPES = ["magiclink", "signup", "email", "invite", "recovery", "email_change"] as const;

/** Where the emailed sign-in link lands. Exchanges its one-time code for a session cookie. */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const next = safeNextPath(params.get("next"));
  const failed = new URL(`/login?error=link&next=${encodeURIComponent(next)}`, siteUrl());
  const db = await sessionClient();
  if (!db) return NextResponse.redirect(failed);

  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = OTP_TYPES.find((t) => t === params.get("type"));
  const { error } = code
    ? await db.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await db.auth.verifyOtp({ token_hash: tokenHash, type: type as EmailOtpType })
      : { error: new Error("missing code") };
  return NextResponse.redirect(error ? failed : new URL(next, siteUrl()));
}
