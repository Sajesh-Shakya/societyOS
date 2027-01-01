import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { generateChaseEmails } from "@/modules/attendance/lib/chase/generator";
import { processAutoSends } from "@/modules/attendance/lib/chase/send";
import { reapplyWaiversForEveryoneWithDebt } from "@/modules/attendance/lib/purchase/interface";
import { createAdminClient } from "@/modules/attendance/lib/supabase/admin";
import { env } from "@/server/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const digest = (value: string) => createHash("sha256").update(value).digest();

export async function GET(request: Request) {
  const secret = env("CRON_SECRET");
  if (!secret) {
    return NextResponse.json({ error: "not configured" }, { status: 503 });
  }
  const given = request.headers.get("authorization") ?? "";
  if (!timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data: clubs, error: clubsError } = await admin.from("club").select("id, slug");
  if (clubsError) {
    return NextResponse.json({ error: `Failed to list clubs: ${clubsError.message}` }, { status: 500 });
  }

  const results: {
    clubSlug: string;
    reapplied?: Awaited<ReturnType<typeof reapplyWaiversForEveryoneWithDebt>>;
    generated?: Awaited<ReturnType<typeof generateChaseEmails>>;
    sent?: Awaited<ReturnType<typeof processAutoSends>>;
    error?: string;
  }[] = [];

  for (const club of clubs ?? []) {
    try {
      const reapplied = await reapplyWaiversForEveryoneWithDebt(club.id);
      const generated = await generateChaseEmails(club.id);
      const sent = await processAutoSends(club.id);
      results.push({ clubSlug: club.slug, reapplied, generated, sent });
    } catch (error) {
      console.error(`Chase-email cron failed for club "${club.slug}":`, error);
      results.push({ clubSlug: club.slug, error: error instanceof Error ? error.message : String(error) });
    }
  }

  return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
