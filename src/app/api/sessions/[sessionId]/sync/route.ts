import { NextResponse } from "next/server";
import { createAdminClient } from "@/modules/attendance/lib/supabase/admin";
import { syncSessionAttendance, SessionNotBoundError, SyncDebouncedError } from "@/modules/attendance/lib/attendance/sync";
import { EactivitiesApiError, EactivitiesNotConfiguredError } from "@/modules/attendance/lib/eactivities/types";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const authHeader = request.headers.get("authorization");
  const expected = `Bearer ${process.env.SYNC_TRIGGER_SECRET}`;
  if (!process.env.SYNC_TRIGGER_SECRET || authHeader !== expected) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { sessionId } = await params;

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
    return NextResponse.json(result);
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
