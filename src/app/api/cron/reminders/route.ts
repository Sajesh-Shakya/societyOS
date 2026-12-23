import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { env, todayIso } from "@/server/env";
import { jsonError } from "@/server/http";
import { runReminders, runRequestReminders } from "@/server/reminders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Vercel Cron calls this daily with `Authorization: Bearer $CRON_SECRET`. */
export async function GET(req: Request) {
  const secret = env("CRON_SECRET");
  if (!secret) return jsonError(503, "Reminders are not configured.");
  const given = req.headers.get("authorization") ?? "";
  if (!timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) return jsonError(401, "Unauthorised.");
  try {
    const today = todayIso();
    const events = await runReminders(today);
    const requests = await runRequestReminders(today);
    return NextResponse.json({ ...events, requests }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("reminders failed:", error instanceof Error ? error.message : "unknown error");
    return jsonError(500, "Reminders failed.");
  }
}
