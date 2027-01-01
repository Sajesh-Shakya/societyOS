"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  createAttendanceClub,
  isClubAdminEmail,
  linkSocietyAttendanceClub,
  syncClubAdminEmail,
} from "@/modules/attendance/lib/auth/require-admin";
import { requireSession } from "@/server/db/session";
import { getSociety, listMembers } from "@/server/store/workspace";

export interface AttendanceLinkState {
  error?: string;
}

const uuid = z.string().uuid();

export async function linkExistingClubAction(
  societyId: string,
  _prev: AttendanceLinkState,
  form: FormData,
): Promise<AttendanceLinkState> {
  const session = await requireSession(`/app/s/${societyId}/attendance`);
  const society = await getSociety(session, societyId);
  if (!society || society.role !== "owner") {
    return { error: "Only society admins can link an attendance club." };
  }
  const clubId = form.get("clubId");
  if (typeof clubId !== "string" || !uuid.safeParse(clubId).success) {
    return { error: "Choose an existing club from the list." };
  }
  const canLink = await isClubAdminEmail(clubId, session.user.email);
  if (!canLink) {
    return { error: "You must be an admin of that attendance club to link it." };
  }
  try {
    await linkSocietyAttendanceClub(society.id, clubId);
    const members = await listMembers(session, society.id);
    await Promise.all(
      members
        .filter((m) => m.role !== "viewer" && m.email)
        .map((m) => syncClubAdminEmail(clubId, m.email)),
    );
  } catch {
    return { error: "Could not link that club. It may already be linked to another society." };
  }
  revalidatePath(`/app/s/${society.id}/attendance`);
  redirect(`/app/s/${society.id}/attendance/sessions`);
}

export async function createClubForSocietyAction(
  societyId: string,
  _prev: AttendanceLinkState,
  form: FormData,
): Promise<AttendanceLinkState> {
  const session = await requireSession(`/app/s/${societyId}/attendance`);
  const society = await getSociety(session, societyId);
  if (!society || society.role !== "owner") {
    return { error: "Only society admins can create an attendance club." };
  }
  const rawSlug = typeof form.get("slug") === "string" ? String(form.get("slug")).trim() : "";
  const slug = rawSlug || society.name;
  try {
    const club = await createAttendanceClub(society.name, slug, session.user.email);
    await linkSocietyAttendanceClub(society.id, club.id);
    const members = await listMembers(session, society.id);
    await Promise.all(
      members
        .filter((m) => m.role !== "viewer" && m.email)
        .map((m) => syncClubAdminEmail(club.id, m.email)),
    );
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not create attendance club." };
  }
  revalidatePath(`/app/s/${society.id}/attendance`);
  redirect(`/app/s/${society.id}/attendance/sessions`);
}
