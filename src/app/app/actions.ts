"use server";

import { syncRequestsFromEvent } from "@/server/event-requests";
import { syncClubAdminEmail } from "@/modules/attendance/lib/auth/require-admin";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { planContentSchema, type PlanContent } from "@/domain/event";
import { generateFaqs } from "@/domain/faq";
import type { Checklist } from "@/domain/plan-eval";
import { getRulebook } from "@/domain/rules/registry";
import { requireSession, safeNextPath, sessionClient, type Session } from "@/server/db/session";
import { sendEmail } from "@/server/email/provider";
import { LIMITS, takeRateLimit, takeRateLimitFor } from "@/server/rate-limit";
import {
  acceptInvite,
  addMemberByEmail,
  canEdit,
  checklistSchema,
  cloneEvent,
  createEvent,
  createInvite,
  createSociety,
  deleteEvent,
  getSociety,
  INVITE_DAYS,
  MEMBER_ROLES,
  removeMember,
  revokeInvite,
  setMemberRole,
  updateEvent,
  type Society,
} from "@/server/store/workspace";
import { siteUrl } from "@/site";

export interface FormState {
  error?: string;
  notice?: string;
}
export type SaveResult = { ok: true } | { ok: false; error: string };

const GENERIC = "Something went wrong. Please try again.";
const email = z.string().trim().toLowerCase().email().max(254);

export async function signIn(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = email.safeParse(form.get("email"));
  if (!parsed.success) return { error: "Enter a valid email address." };
  const db = await sessionClient();
  if (!db) return { error: "Sign-in is not set up on this deployment yet." };
  if (!(await takeRateLimit(LIMITS.signIn, await headers()))) {
    return { error: "Too many sign-in emails requested. Please wait a few minutes." };
  }
  const next = safeNextPath(form.get("next"));
  const { error } = await db.auth.signInWithOtp({
    email: parsed.data,
    options: { emailRedirectTo: `${siteUrl()}/auth/confirm?next=${encodeURIComponent(next)}` },
  });
  if (error) console.error("sign-in email failed:", error.code ?? error.status);
  // Same reply either way, so the form does not reveal which addresses have accounts.
  return { notice: `If ${parsed.data} can receive email, a sign-in link is on its way. Open it in this browser. It works once and expires in an hour.` };
}

async function member(societyId: string, path: string): Promise<{ session: Session; society: Society }> {
  const session = await requireSession(path);
  const society = await getSociety(session, societyId);
  if (!society) redirect("/app");
  return { session, society };
}

const societyInput = z.object({
  name: z.string().trim().min(2).max(80),
  universityId: z.string().max(40),
  bodyId: z.string().max(40),
});

export async function createSocietyAction(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await requireSession("/app");
  const parsed = societyInput.safeParse({ name: form.get("name"), universityId: form.get("universityId"), bodyId: form.get("bodyId") });
  if (!parsed.success) return { error: "Give the society a name of 2 to 80 characters." };
  const { name, universityId, bodyId } = parsed.data;
  if (!getRulebook(universityId)?.bodies.some((b) => b.id === bodyId)) return { error: "Choose a union from the list." };
  let id: string;
  try {
    id = await createSociety(session, name, universityId, bodyId);
  } catch {
    return { error: "The society could not be created. You can own at most 10." };
  }
  redirect(`/app/s/${id}`);
}

/** Saves a confirmed plan as an event in the society and returns where to go next. */
export async function createEventAction(societyId: string, content: PlanContent): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const { session, society } = await member(societyId, `/app/s/${societyId}/new`);
  if (!canEdit(society.role)) return { ok: false, error: "Viewers cannot add events." };
  const parsed = planContentSchema.safeParse(content);
  if (!parsed.success) return { ok: false, error: "Check the event details and try again." };
  try {
    const id = await createEvent(session, society, { ...parsed.data, faqItems: generateFaqs(parsed.data) });
    revalidatePath(`/app/s/${society.id}`);
    return { ok: true, path: `/app/s/${society.id}/events/${id}` };
  } catch {
    return { ok: false, error: GENERIC };
  }
}

export async function saveEventAction(societyId: string, eventId: string, content: PlanContent, checklist: Checklist): Promise<SaveResult> {
  const { session, society } = await member(societyId, `/app/s/${societyId}/events/${eventId}`);
  if (!canEdit(society.role)) return { ok: false, error: "You have view access, so changes are not saved." };
  const parsed = z.object({ content: planContentSchema, checklist: checklistSchema }).safeParse({ content, checklist });
  if (!parsed.success) return { ok: false, error: "Not saved: finish the row you are editing." };
  try {
    const saved = await updateEvent(
      session,
      society,
      eventId,
      { ...parsed.data.content, faqItems: generateFaqs(parsed.data.content) },
      parsed.data.checklist,
    );
    if (saved) await syncRequestsFromEvent(session, society, eventId, parsed.data.content, parsed.data.checklist);
    return saved ? { ok: true } : { ok: false, error: "This event no longer exists." };
  } catch {
    return { ok: false, error: "Not saved. Check your connection; we will retry on your next change." };
  }
}

export async function cloneEventAction(societyId: string, eventId: string): Promise<void> {
  const { session, society } = await member(societyId, `/app/s/${societyId}`);
  if (!canEdit(society.role)) redirect(`/app/s/${society.id}`);
  const id = await cloneEvent(session, society, eventId);
  revalidatePath(`/app/s/${society.id}`);
  redirect(id ? `/app/s/${society.id}/events/${id}` : `/app/s/${society.id}`);
}

export async function deleteEventAction(societyId: string, eventId: string): Promise<void> {
  const { session, society } = await member(societyId, `/app/s/${societyId}`);
  if (canEdit(society.role)) await deleteEvent(session, society.id, eventId);
  revalidatePath(`/app/s/${society.id}`);
  redirect(`/app/s/${society.id}`);
}

const inviteInput = z.object({ email, role: z.enum(MEMBER_ROLES) });

export async function inviteAction(societyId: string, _prev: FormState, form: FormData): Promise<FormState> {
  const path = `/app/s/${societyId}/members`;
  const { session, society } = await member(societyId, path);
  if (society.role !== "owner") return { error: "Only society admins can add or invite people." };
  const parsed = inviteInput.safeParse({ email: form.get("email"), role: form.get("role") });
  if (!parsed.success) return { error: "Enter a valid email address and choose a role." };
  if (!(await takeRateLimitFor(LIMITS.invite, session.user.id))) return { error: "Invite limit reached. Try again in an hour." };
  try {
    // If an account already exists for this email, associate them with the society immediately.
    const addedUserId = await addMemberByEmail(session, society.id, parsed.data.email, parsed.data.role);
    if (addedUserId) {
      if (society.attendanceClubId && parsed.data.role !== "viewer") {
        await syncClubAdminEmail(society.attendanceClubId, parsed.data.email);
      }
      revalidatePath(path);
      return {
        notice: `${parsed.data.email} added to ${society.name} as ${parsed.data.role === "owner" ? "Admin" : parsed.data.role}.`,
      };
    }
    const token = await createInvite(session, society.id, parsed.data.email, parsed.data.role);
    await sendEmail({
      to: parsed.data.email,
      kind: "invite",
      subject: `Join ${society.name} on SocOS`,
      text: [
        `${session.user.email} invited you to ${society.name} on SocOS as ${parsed.data.role === "owner" ? "Admin" : parsed.data.role}.`,
        "",
        `Accept the invite: ${siteUrl()}/invite/${token}`,
        "",
        `Sign in with this email address. The link works once and expires in ${INVITE_DAYS} days.`,
      ].join("\n"),
    });
  } catch {
    return { error: "The invite could not be sent. Please try again." };
  }
  revalidatePath(path);
  return { notice: `Invite sent to ${parsed.data.email}.` };
}

export async function revokeInviteAction(societyId: string, inviteId: string): Promise<void> {
  const path = `/app/s/${societyId}/members`;
  const { session, society } = await member(societyId, path);
  if (z.string().uuid().safeParse(inviteId).success) await revokeInvite(session, society.id, inviteId);
  revalidatePath(path);
}

export async function setRoleAction(societyId: string, userId: string, _prev: FormState, form: FormData): Promise<FormState> {
  const path = `/app/s/${societyId}/members`;
  const { session, society } = await member(societyId, path);
  const role = z.enum(MEMBER_ROLES).safeParse(form.get("role"));
  if (!role.success || !z.string().uuid().safeParse(userId).success) return { error: GENERIC };
  const error = await setMemberRole(session, society.id, userId, role.data);
  revalidatePath(path);
  return error ? { error } : { notice: "Role updated." };
}

export async function removeMemberAction(societyId: string, userId: string, _prev: FormState): Promise<FormState> {
  const path = `/app/s/${societyId}/members`;
  const { session, society } = await member(societyId, path);
  if (!z.string().uuid().safeParse(userId).success) return { error: GENERIC };
  const error = await removeMember(session, society.id, userId);
  if (error) return { error };
  if (userId === session.user.id) redirect("/app");
  revalidatePath(path);
  return { notice: "Member removed." };
}

export async function acceptInviteAction(token: string, _prev: FormState): Promise<FormState> {
  const session = await requireSession(`/invite/${token}`);
  const societyId = /^[A-Za-z0-9_-]{20,100}$/.test(token) ? await acceptInvite(session, token) : null;
  if (!societyId) {
    return { error: `This invite is not valid for ${session.user.email}. It may have expired, been used already, or been sent to a different address.` };
  }
  redirect(`/app/s/${societyId}`);
}
