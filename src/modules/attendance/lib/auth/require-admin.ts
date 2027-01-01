import "server-only";
import { cache } from "react";
import { getSession } from "@/server/db/session";
import { canEdit, getSociety, type Society } from "@/server/store/workspace";
import { createAdminClient } from "@/modules/attendance/lib/supabase/admin";

export class UnauthorizedError extends Error {}
export class ClubNotLinkedError extends Error {}

export interface AttendanceContext {
  email: string;
  clubId: string;
  clubName: string;
  society: Society;
}

/**
 * Enforces societyOS membership and resolves the linked attendance club.
 * Any society admin (owner) or committee member can operate attendance for
 * their society's linked club.
 */
export const requireAdmin = cache(async (societyId: string): Promise<AttendanceContext> => {
  const session = await getSession();
  if (!session) throw new UnauthorizedError("Not signed in");

  const society = await getSociety(session, societyId);
  if (!society) throw new UnauthorizedError("Not authorized for this society.");
  if (!canEdit(society.role)) throw new UnauthorizedError("Viewers cannot modify attendance.");

  if (!society.attendanceClubId) {
    throw new ClubNotLinkedError("No attendance club linked to this society yet.");
  }

  return {
    email: session.user.email,
    clubId: society.attendanceClubId,
    clubName: society.name,
    society,
  };
});

export interface ClubOption {
  id: string;
  name: string;
  slug: string;
}

/** Lists attendance clubs in the shared Supabase project that the user administers or that exist for linking. */
export async function listAttendanceClubs(): Promise<ClubOption[]> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.from("club").select("id, name, slug").order("name");
    if (error) return [];
    return (data ?? []).map((c) => ({
      id: c.id as string,
      name: c.name as string,
      slug: c.slug as string,
    }));
  } catch {
    return [];
  }
}

/** Ensures an email is recorded in the attendance `admin` table for the given club. */
export async function syncClubAdminEmail(clubId: string, email: string): Promise<void> {
  try {
    const admin = createAdminClient();
    await admin
      .from("admin")
      .upsert({ email: email.toLowerCase(), club_id: clubId }, { onConflict: "email,club_id", ignoreDuplicates: true });
  } catch {
    // Non-fatal if the attendance tables are not provisioned in a local dev DB.
  }
}

/** Creates a new `club` row in the shared Supabase project and registers the creator's email as admin. */
export async function createAttendanceClub(name: string, slug: string, adminEmail: string): Promise<ClubOption> {
  const admin = createAdminClient();
  const cleanSlug = slug
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const { data, error } = await admin
    .from("club")
    .insert({ name: name.trim(), slug: cleanSlug || `club-${Date.now()}` })
    .select("id, name, slug")
    .single();
  if (error || !data) throw new Error(error?.message ?? "Could not create attendance club.");
  await syncClubAdminEmail(data.id as string, adminEmail);
  return { id: data.id as string, name: data.name as string, slug: data.slug as string };
}
