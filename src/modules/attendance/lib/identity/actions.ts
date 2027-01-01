"use server";

import { z } from "zod";
import { requireAdmin } from "@/modules/attendance/lib/auth/require-admin";
import {
  matchPurchaseToPerson,
  PERSON_NOT_FOUND,
  PURCHASE_NOT_FOUND,
  PURCHASE_NOT_UNMATCHED,
  type MatchPurchaseResult,
} from "@/modules/attendance/lib/identity/match-purchase";
import { mergePeople } from "@/modules/attendance/lib/identity/merge";
import { archivePerson, renamePerson, unarchivePerson, PERSON_HAS_DEBT } from "@/modules/attendance/lib/identity/person-admin";
import { NAME_REQUIRED_ERROR } from "@/modules/attendance/lib/identity/person-name";
import { NAME_TOO_LONG_ERROR } from "@/modules/attendance/lib/identity/walk-in-schema";
import { loadClubPeople, nameKeyOf } from "@/modules/attendance/lib/identity/review-queries";
import {
  findSameNameUnmatched,
  matchSameNameUnmatched,
  suggestPersonsForPurchase,
  type PersonSuggestion,
} from "@/modules/attendance/lib/identity/suggestions";
import { changePurchaseMatch, MATCH_CHANGE_USER_SAFE, undoPurchaseMatchEvent } from "@/modules/attendance/lib/identity/change-purchase-match";
import {
  CID_TAKEN,
  CONFLICT_NOT_FOUND,
  CONFLICT_NOT_OPEN,
  dismissSameNameGroup,
  HOLDER_CHANGED,
  HOLDER_NOT_OUTRANKED,
  keepCurrent,
  NO_OTHER_PERSON,
  PARTIAL_CID_MOVE,
  PERSON_CHANGED,
  takeCidFromHolder,
  // Aliased: the brief's name trips react-hooks/rules-of-hooks (it isn't a hook).
  useIncoming as applyIncomingCid,
} from "@/modules/attendance/lib/identity/resolve";

// Expected failures come back as { error } values: Next.js strips thrown
// messages from Server Actions in production. Anything unexpected still
// throws and is caught by the client.

const idSchema = z.string().uuid();
const matchInputSchema = z.object({
  purchaseId: idSchema,
  personId: idSchema,
  adoptCid: z.boolean(),
});

const USER_SAFE: Record<string, string> = {
  [PURCHASE_NOT_FOUND]: "That purchase no longer exists.",
  [PURCHASE_NOT_UNMATCHED]: "That purchase has already been matched.",
  [PERSON_NOT_FOUND]: "That person isn't in this club.",
  ...MATCH_CHANGE_USER_SAFE,
  [PERSON_HAS_DEBT]: "This person still owes money, so they can't be archived yet.",
  [NAME_REQUIRED_ERROR]: NAME_REQUIRED_ERROR,
  [NAME_TOO_LONG_ERROR]: NAME_TOO_LONG_ERROR,
  [CONFLICT_NOT_FOUND]: "That conflict no longer exists.",
  [CONFLICT_NOT_OPEN]: "That conflict has already been dealt with.",
  [CID_TAKEN]: "That CID is now held by someone else.",
  [NO_OTHER_PERSON]: "No one else holds that CID.",
  [HOLDER_NOT_OUTRANKED]: "The other person's CID is just as trusted, so it can't be taken. Keep current instead.",
  [HOLDER_CHANGED]: "The other person no longer holds that CID. Reload and try again.",
  [PERSON_CHANGED]: "This person's CID changed since the conflict was recorded. Reload and try again.",
  [PARTIAL_CID_MOVE]:
    "The CID move was only partly applied. Check both people's CIDs; the change is listed under Recent changes.",
};

function userSafe(err: unknown): string | undefined {
  return err instanceof Error ? USER_SAFE[err.message] : undefined;
}

export async function matchPurchaseToPersonAction(
  clubSlug: string,
  purchaseId: string,
  personId: string,
  options: { adoptCid: boolean },
): Promise<MatchPurchaseResult | { error: string }> {
  const { clubId, email } = await requireAdmin(clubSlug);
  const parsed = matchInputSchema.safeParse({ purchaseId, personId, adoptCid: options?.adoptCid });
  if (!parsed.success) return { error: "Invalid purchase or person." };
  try {
    // A saved match whose follow-up steps failed comes back as a success
    // carrying `warnings`; it is passed through unchanged for the client.
    return await matchPurchaseToPerson(
      clubId,
      parsed.data.purchaseId,
      parsed.data.personId,
      { adoptCid: parsed.data.adoptCid },
      email,
    );
  } catch (err) {
    const safe = err instanceof Error ? USER_SAFE[err.message] : undefined;
    if (safe) return { error: safe };
    throw err;
  }
}

export async function suggestPersonsAction(
  clubSlug: string,
  purchaseId: string,
): Promise<PersonSuggestion[] | { error: string }> {
  const { clubId } = await requireAdmin(clubSlug);
  const parsed = idSchema.safeParse(purchaseId);
  if (!parsed.success) return { error: "Invalid purchase." };
  try {
    return await suggestPersonsForPurchase(clubId, parsed.data);
  } catch (err) {
    if (err instanceof Error && err.message === PURCHASE_NOT_FOUND) return { error: USER_SAFE[PURCHASE_NOT_FOUND] };
    throw err;
  }
}

const resolveInputSchema = z.object({
  conflictId: idSchema,
  resolution: z.enum(["keep_current", "use_incoming"]),
});

/** "Keep current" (dismiss) or "Use incoming" on an open CID conflict. */
export async function resolveConflictAction(
  clubSlug: string,
  conflictId: string,
  resolution: "keep_current" | "use_incoming",
): Promise<{ ok: true } | { error: string }> {
  const { clubId, email } = await requireAdmin(clubSlug);
  const parsed = resolveInputSchema.safeParse({ conflictId, resolution });
  if (!parsed.success) return { error: "Invalid conflict." };
  try {
    if (parsed.data.resolution === "keep_current") await keepCurrent(clubId, parsed.data.conflictId, email);
    else await applyIncomingCid(clubId, parsed.data.conflictId, email);
    return { ok: true };
  } catch (err) {
    const safe = userSafe(err);
    if (safe) return { error: safe };
    throw err;
  }
}

/** "Take this CID from the other person" on an open CID conflict. */
export async function takeCidFromOtherPersonAction(
  clubSlug: string,
  conflictId: string,
): Promise<{ ok: true } | { error: string }> {
  const { clubId, email } = await requireAdmin(clubSlug);
  const parsed = idSchema.safeParse(conflictId);
  if (!parsed.success) return { error: "Invalid conflict." };
  try {
    await takeCidFromHolder(clubId, parsed.data, email);
    return { ok: true };
  } catch (err) {
    const safe = userSafe(err);
    if (safe) return { error: safe };
    throw err;
  }
}

const dismissInputSchema = z.object({
  nameKey: z.string().min(1).max(500),
  membersHash: z.string().regex(/^[0-9a-f]{40}$/),
});

/** "Not the same person" on a same-name group. */
export async function dismissSameNameGroupAction(
  clubSlug: string,
  nameKey: string,
  membersHash: string,
): Promise<{ ok: true } | { error: string }> {
  const { clubId, email } = await requireAdmin(clubSlug);
  const parsed = dismissInputSchema.safeParse({ nameKey, membersHash });
  if (!parsed.success) return { error: "Invalid group." };
  await dismissSameNameGroup(clubId, parsed.data.nameKey, parsed.data.membersHash, email);
  return { ok: true };
}

const mergeInputSchema = z.object({
  keepId: z.string().uuid(),
  mergeIds: z.array(z.string().uuid()).min(1).max(20),
});

/** "Same person": merges the chosen duplicates into the kept person. */
export async function mergeSameNameAction(
  clubSlug: string,
  keepId: string,
  mergeIds: string[],
): Promise<{ ok: true; merged: number } | { error: string }> {
  const { clubId, email } = await requireAdmin(clubSlug);
  const parsed = mergeInputSchema.safeParse({ keepId, mergeIds });
  if (!parsed.success) return { error: "Invalid selection." };
  if (parsed.data.mergeIds.includes(parsed.data.keepId)) return { error: "Choose a different person to keep." };
  // Only people who share a name can be merged from here.
  const people = await loadClubPeople(clubId);
  const byId = new Map(people.map((p) => [p.id, p]));
  const chosen = [parsed.data.keepId, ...parsed.data.mergeIds].map((id) => byId.get(id));
  if (chosen.some((p) => !p)) return { error: "Person not found." };
  if (new Set(chosen.map((p) => nameKeyOf(p!.full_name ?? ""))).size !== 1) {
    return { error: "These people do not share a name." };
  }
  const result = await mergePeople(clubId, parsed.data.keepId, parsed.data.mergeIds, email);
  return { ok: true, merged: result.merged };
}

const renameInputSchema = z.object({ personId: idSchema, fullName: z.string().max(1000) });

/** Edit a person's name from the people review. */
export async function renamePersonAction(
  clubSlug: string,
  personId: string,
  fullName: string,
): Promise<{ ok: true; fullName: string } | { error: string }> {
  const { clubId, email } = await requireAdmin(clubSlug);
  const parsed = renameInputSchema.safeParse({ personId, fullName });
  if (!parsed.success) return { error: "Invalid name." };
  try {
    const result = await renamePerson(clubId, parsed.data.personId, parsed.data.fullName, email);
    return { ok: true, fullName: result.fullName };
  } catch (err) {
    const safe = userSafe(err);
    if (safe) return { error: safe };
    throw err;
  }
}

/** Archive (hide) a person who owes nothing. */
export async function archivePersonAction(
  clubSlug: string,
  personId: string,
): Promise<{ ok: true } | { error: string }> {
  const { clubId, email } = await requireAdmin(clubSlug);
  const parsed = idSchema.safeParse(personId);
  if (!parsed.success) return { error: "Invalid person." };
  try {
    await archivePerson(clubId, parsed.data, email);
    return { ok: true };
  } catch (err) {
    const safe = userSafe(err);
    if (safe) return { error: safe };
    throw err;
  }
}

/** Bring an archived person back. */
export async function unarchivePersonAction(
  clubSlug: string,
  personId: string,
): Promise<{ ok: true } | { error: string }> {
  const { clubId, email } = await requireAdmin(clubSlug);
  const parsed = idSchema.safeParse(personId);
  if (!parsed.success) return { error: "Invalid person." };
  try {
    await unarchivePerson(clubId, parsed.data, email);
    return { ok: true };
  } catch (err) {
    const safe = userSafe(err);
    if (safe) return { error: safe };
    throw err;
  }
}

const changeTargetSchema = z.union([z.object({ personId: idSchema }), z.object({ unmatched: z.literal(true) })]);

/** Moves a purchase to another person, or unmatches it. */
export async function changePurchaseMatchAction(
  clubSlug: string,
  purchaseId: string,
  target: { personId: string } | { unmatched: true },
): Promise<{ ok: true; changed: boolean; eventId: string | null; warnings?: string[] } | { error: string }> {
  const { clubId, email } = await requireAdmin(clubSlug);
  const parsedId = idSchema.safeParse(purchaseId);
  const parsedTarget = changeTargetSchema.safeParse(target);
  if (!parsedId.success || !parsedTarget.success) return { error: "Invalid purchase or person." };
  try {
    const res = await changePurchaseMatch(clubId, parsedId.data, parsedTarget.data, email);
    return { ok: true, ...res };
  } catch (err) {
    const safe = userSafe(err);
    if (safe) return { error: safe };
    throw err;
  }
}

/** Reverses one purchase match event. */
export async function undoPurchaseMatchAction(
  clubSlug: string,
  eventId: string,
): Promise<{ ok: true; warnings?: string[] } | { error: string }> {
  const { clubId, email } = await requireAdmin(clubSlug);
  const parsed = idSchema.safeParse(eventId);
  if (!parsed.success) return { error: "Invalid change." };
  try {
    const res = await undoPurchaseMatchEvent(clubId, parsed.data, email);
    return { ok: true, ...(res?.warnings ? { warnings: res.warnings } : {}) };
  } catch (err) {
    const safe = userSafe(err);
    if (safe) return { error: safe };
    throw err;
  }
}

const sameNameInputSchema = z.object({ purchaseId: idSchema, personId: idSchema });

/** Matches every other unmatched purchase that looks like the same buyer. */
export async function matchSameNameAction(
  clubSlug: string,
  purchaseId: string,
  personId: string,
): Promise<{ ok: true; matched: number; failed?: number } | { error: string }> {
  const { clubId, email } = await requireAdmin(clubSlug);
  const parsed = sameNameInputSchema.safeParse({ purchaseId, personId });
  if (!parsed.success) return { error: "Invalid purchase or person." };
  try {
    const { matched, failed } = await matchSameNameUnmatched(
      clubId,
      parsed.data.purchaseId,
      parsed.data.personId,
      email,
    );
    return { ok: true, matched, ...(failed > 0 ? { failed } : {}) };
  } catch (err) {
    const safe = userSafe(err);
    if (safe) return { error: safe };
    throw err;
  }
}

/** How many purchases matchSameNameAction would match. */
export async function countSameNameUnmatchedAction(
  clubSlug: string,
  purchaseId: string,
): Promise<{ ok: true; count: number } | { error: string }> {
  const { clubId } = await requireAdmin(clubSlug);
  const parsed = idSchema.safeParse(purchaseId);
  if (!parsed.success) return { error: "Invalid purchase." };
  try {
    return { ok: true, count: (await findSameNameUnmatched(clubId, parsed.data)).length };
  } catch (err) {
    const safe = userSafe(err);
    if (safe) return { error: safe };
    throw err;
  }
}
