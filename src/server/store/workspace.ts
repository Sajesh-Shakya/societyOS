import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { academicYearOf, nextAcademicYear } from "@/domain/academic-year";
import { checklistEntrySchema, planContentSchema, type PlanContent } from "@/domain/event";
import { cloneForNextYear } from "@/domain/handover";
import type { Checklist } from "@/domain/plan-eval";
import type { Session } from "../db/session";
import { todayIso } from "../env";

/**
 * Society workspace data. Every call uses the signed-in user's client, so RLS decides what they can
 * read and write; nothing here uses the service role.
 */

export const MEMBER_ROLES = ["owner", "committee", "viewer"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];
export const canEdit = (role: MemberRole): boolean => role !== "viewer";

export const checklistSchema = z.record(z.string().max(80), checklistEntrySchema);
const uuid = z.string().uuid();
export const isUuid = (value: string): boolean => uuid.safeParse(value).success;

export interface Society {
  id: string;
  name: string;
  universityId: string;
  bodyId: string;
  role: MemberRole;
  attendanceClubId: string | null;
}

export interface SavedEvent {
  id: string;
  societyId: string;
  academicYear: string;
  content: PlanContent;
  checklist: Checklist;
  clonedFrom: string | null;
}

export interface Member {
  userId: string;
  email: string;
  role: MemberRole;
}

export interface Invite {
  id: string;
  email: string;
  role: MemberRole;
  expiresAt: string;
}

const fail = (what: string, code?: string): never => {
  throw new Error(`${what} (${code ?? "no row"})`);
};

interface SocietyRow {
  id: string;
  name: string;
  university_id: string;
  body_id: string;
  attendance_club_id: string | null;
}

export async function listSocieties({ db, user }: Session): Promise<Society[]> {
  const { data, error } = await db
    .from("society_members")
    .select("role, societies (id, name, university_id, body_id, attendance_club_id)")
    .eq("user_id", user.id);
  if (error) fail("Could not list societies", error.code);
  return (data ?? [])
    .flatMap((row) => {
      const s = (Array.isArray(row.societies) ? row.societies[0] : row.societies) as SocietyRow | null;
      return s
        ? [
            {
              id: s.id,
              name: s.name,
              universityId: s.university_id,
              bodyId: s.body_id,
              role: row.role as MemberRole,
              attendanceClubId: s.attendance_club_id ?? null,
            },
          ]
        : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Null when the society does not exist or the user is not a member: the two are indistinguishable. */
export async function getSociety(session: Session, societyId: string): Promise<Society | null> {
  if (!isUuid(societyId)) return null;
  return (await listSocieties(session)).find((s) => s.id === societyId) ?? null;
}

export async function createSociety({ db }: Session, name: string, universityId: string, bodyId: string): Promise<string> {
  const { data, error } = await db.rpc("create_society", { p_name: name, p_university_id: universityId, p_body_id: bodyId });
  if (error || typeof data !== "string") fail("Could not create society", error?.code);
  return data as string;
}

const EVENT_COLUMNS = "id, society_id, academic_year, content, checklist, cloned_from";

function toEvent(row: Record<string, unknown>): SavedEvent | null {
  // Committee members can write these columns directly through the API, so they are parsed on read.
  const content = planContentSchema.safeParse(row.content);
  if (!content.success) return null;
  const checklist = checklistSchema.safeParse(row.checklist);
  return {
    id: row.id as string,
    societyId: row.society_id as string,
    academicYear: row.academic_year as string,
    content: content.data,
    checklist: checklist.success ? checklist.data : {},
    clonedFrom: (row.cloned_from as string | null) ?? null,
  };
}

export async function listEvents({ db }: Session, societyId: string): Promise<SavedEvent[]> {
  const { data, error } = await db
    .from("events")
    .select(EVENT_COLUMNS)
    .eq("society_id", societyId)
    .order("event_date", { ascending: true, nullsFirst: false })
    .limit(500);
  if (error) fail("Could not list events", error.code);
  return (data ?? []).flatMap((row) => toEvent(row) ?? []);
}

export async function getEvent({ db }: Session, societyId: string, eventId: string): Promise<SavedEvent | null> {
  if (!isUuid(societyId) || !isUuid(eventId)) return null;
  const { data, error } = await db.from("events").select(EVENT_COLUMNS).eq("id", eventId).eq("society_id", societyId).maybeSingle();
  if (error) fail("Could not load event", error.code);
  return data ? toEvent(data) : null;
}

/** A dated event belongs to the year of its date; an undated one keeps the year it was filed under. */
const eventColumns = (content: PlanContent, checklist: Checklist) => ({
  title: content.facts.title,
  event_date: content.facts.eventDate,
  ...(content.facts.eventDate ? { academic_year: academicYearOf(content.facts.eventDate) } : {}),
  content,
  checklist,
});

/** The society, not the request, decides which rulebook a saved event uses. */
const forSociety = (content: PlanContent, society: Society): PlanContent =>
  planContentSchema.parse({ ...content, facts: { ...content.facts, universityId: society.universityId, bodyId: society.bodyId } });

export async function createEvent(
  { db, user }: Session,
  society: Society,
  content: PlanContent,
  checklist: Checklist = {},
  clonedFrom: string | null = null,
  undatedYear: string = academicYearOf(todayIso()),
): Promise<string> {
  const valid = forSociety(content, society);
  const { data, error } = await db
    .from("events")
    .insert({
      society_id: society.id,
      university_id: society.universityId,
      body_id: society.bodyId,
      created_by: user.id,
      cloned_from: clonedFrom,
      academic_year: undatedYear,
      ...eventColumns(valid, checklistSchema.parse(checklist)),
    })
    .select("id")
    .single();
  if (error || !data) fail("Could not save event", error?.code);
  return data!.id as string;
}

/** False when RLS let no row through: the event is gone or the user may not edit it. */
export async function updateEvent({ db }: Session, society: Society, eventId: string, content: PlanContent, checklist: Checklist): Promise<boolean> {
  const { data, error } = await db
    .from("events")
    .update(eventColumns(forSociety(content, society), checklistSchema.parse(checklist)))
    .eq("id", eventId)
    .eq("society_id", society.id)
    .select("id");
  if (error) fail("Could not save event", error.code);
  return (data ?? []).length === 1;
}

export async function deleteEvent({ db }: Session, societyId: string, eventId: string): Promise<boolean> {
  const { data, error } = await db.from("events").delete().eq("id", eventId).eq("society_id", societyId).select("id");
  if (error) fail("Could not delete event", error.code);
  return (data ?? []).length === 1;
}

export async function cloneEvent(session: Session, society: Society, eventId: string): Promise<string | null> {
  const source = await getEvent(session, society.id, eventId);
  if (!source) return null;
  const next = cloneForNextYear(source.content, source.checklist);
  return createEvent(session, society, next.content, next.checklist, source.id, nextAcademicYear(source.academicYear));
}

export async function listMembers({ db }: Session, societyId: string): Promise<Member[]> {
  const { data: rows, error } = await db.from("society_members").select("user_id, role").eq("society_id", societyId);
  if (error) fail("Could not list members", error.code);
  const ids = (rows ?? []).map((r) => r.user_id as string);
  const { data: profiles, error: profileError } = await db.from("profiles").select("id, email").in("id", ids);
  if (profileError) fail("Could not list members", profileError.code);
  const emails = new Map((profiles ?? []).map((p) => [p.id as string, p.email as string]));
  return (rows ?? [])
    .map((r) => ({ userId: r.user_id as string, email: emails.get(r.user_id as string) ?? "", role: r.role as MemberRole }))
    .sort((a, b) => MEMBER_ROLES.indexOf(a.role) - MEMBER_ROLES.indexOf(b.role) || a.email.localeCompare(b.email));
}

/** Database error codes raised by the membership triggers, mapped to messages safe to show. */
const memberError = (code: string | undefined): string =>
  code === "23514" ? "A society must keep at least one owner." : "That change could not be made.";

export async function setMemberRole({ db }: Session, societyId: string, userId: string, role: MemberRole): Promise<string | null> {
  const { data, error } = await db.from("society_members").update({ role }).eq("society_id", societyId).eq("user_id", userId).select("user_id");
  if (error || (data ?? []).length !== 1) return memberError(error?.code);
  return null;
}

export async function removeMember({ db }: Session, societyId: string, userId: string): Promise<string | null> {
  const { data, error } = await db.from("society_members").delete().eq("society_id", societyId).eq("user_id", userId).select("user_id");
  if (error || (data ?? []).length !== 1) return memberError(error?.code);
  return null;
}

export async function listInvites({ db }: Session, societyId: string): Promise<Invite[]> {
  const { data, error } = await db
    .from("society_invites")
    .select("id, email, role, expires_at")
    .eq("society_id", societyId)
    .is("accepted_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) fail("Could not list invites", error.code);
  return (data ?? []).map((i) => ({ id: i.id as string, email: i.email as string, role: i.role as MemberRole, expiresAt: i.expires_at as string }));
}

export const INVITE_DAYS = 7;
export const hashInviteToken = (token: string): string => createHash("sha256").update(token, "utf8").digest("hex");

/** Returns the one-time token for the invite link. Only its hash is stored. */
export async function createInvite({ db, user }: Session, societyId: string, email: string, role: MemberRole): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const { error } = await db.from("society_invites").insert({
    society_id: societyId,
    email: email.toLowerCase(),
    role,
    token_hash: hashInviteToken(token),
    invited_by: user.id,
    expires_at: new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString(),
  });
  if (error) fail("Could not create invite", error.code);
  return token;
}

export async function revokeInvite({ db }: Session, societyId: string, inviteId: string): Promise<void> {
  const { error } = await db.from("society_invites").delete().eq("id", inviteId).eq("society_id", societyId);
  if (error) fail("Could not revoke invite", error.code);
}

/** The society joined, or null when the invite is invalid, expired or addressed to someone else. */
export async function acceptInvite({ db }: Session, token: string): Promise<string | null> {
  const { data, error } = await db.rpc("accept_invite", { p_token: token });
  return error || typeof data !== "string" ? null : data;
}

/**
 * Adds an existing user account directly to a society as owner (admin), committee, or viewer.
 * Returns their userId if found, or null if no account with that email exists yet.
 */
export async function addMemberByEmail(
  { db }: Session,
  societyId: string,
  email: string,
  role: MemberRole,
): Promise<string | null> {
  const { data, error } = await db.rpc("add_society_member_by_email", {
    p_society_id: societyId,
    p_email: email.toLowerCase(),
    p_role: role,
  });
  if (error) fail("Could not add member", error.code);
  return typeof data === "string" ? data : null;
}

export async function setSocietyAttendanceClub(
  { db }: Session,
  societyId: string,
  clubId: string | null,
): Promise<void> {
  const { error } = await db
    .from("societies")
    .update({ attendance_club_id: clubId })
    .eq("id", societyId);
  if (error) fail("Could not link attendance club", error.code);
}
