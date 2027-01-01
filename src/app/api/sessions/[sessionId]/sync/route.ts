import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { syncSessionAttendance, SessionNotBoundError, SyncDebouncedError } from "@/modules/attendance/lib/attendance/sync";
import { EactivitiesApiError, EactivitiesNotConfiguredError } from "@/modules/attendance/lib/eactivities/types";
import { createAdminClient } from "@/modules/attendance/lib/supabase/admin";
import { env } from "@/server/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const digest = (value: string) => createHash("sha256").update(value).digest();
const sessionIdSchema = z.string().uuid();

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const secret = env("SYNC_TRIGGER_SECRET");
  if (!secret) {
    return NextResponse.json({ error: "not configured" }, { status: 503 });
  }
  const given = request.headers.get("authorization") ?? "";
  if (!timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { sessionId: rawSessionId } = await params;
  const parsed = sessionIdSchema.safeParse(rawSessionId);
  if (!parsed.success) {
    return NextResponse.json({ error: "valid sessionId UUID is required" }, { status: 400 });
  }
  const sessionId = parsed.data;

  try {
    const admin = createAdminClient();
    const { data: session, error: sessionError } = await admin
      .from("session")
      .select("club_id")
      .eq("id", sessionId)
      .single();
    if (sessionError) throw sessionError;
    if (!session.club_id) {
      return NextResponse.json({ error: "session has no club_id" }, { status: 400 });
    }

    const result = await syncSessionAttendance(sessionId, session.club_id);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof SessionNotBoundError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof SyncDebouncedError) {
      return NextResponse.json({ error: error.message }, { status: 429 });
    }
    if (error instanceof EactivitiesNotConfiguredError) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (error instanceof EactivitiesApiError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
