import { createClubScopedClient } from "@/modules/attendance/lib/supabase/club-scoped";
import { isStudentMemberType } from "@/modules/attendance/lib/purchase/types";
import { PURCHASE_NOT_FOUND, PERSON_NOT_FOUND } from "@/modules/attendance/lib/identity/match-purchase";

export { PURCHASE_NOT_FOUND, PERSON_NOT_FOUND };
export const PURCHASE_HAS_CHANGED = "Purchase has changed";
export const NOTHING_TO_UNDO = "Nothing to undo";

export type ChangeMatchResult = { changed: boolean; eventId: string | null; warnings?: string[] };

type HookPoint = "afterChange";
let testHook: ((point: HookPoint) => Promise<void>) | null = null;

/** No-op in production; tests inject failures via __testing.setHook. */
async function hook(point: HookPoint): Promise<void> {
  if (testHook) await testHook(point);
}

/** Messages shown to admins for the errors above (used by the server actions). */
export const MATCH_CHANGE_USER_SAFE: Record<string, string> = {
  [PURCHASE_HAS_CHANGED]: "That purchase was changed by someone else. Reload and try again.",
  [NOTHING_TO_UNDO]: "There is nothing to undo for that change.",
};

const KNOWN_ERRORS = [PURCHASE_NOT_FOUND, PERSON_NOT_FOUND, PURCHASE_HAS_CHANGED, NOTHING_TO_UNDO];

/** Maps a Postgres exception from the SQL functions to its exact message string. */
function toKnownError(err: { message?: string }): Error {
  const known = KNOWN_ERRORS.find((m) => err.message?.includes(m));
  return known ? new Error(known) : (err as unknown as Error);
}

/**
 * person.is_student follows the person's most recent purchase (ingest's rule,
 * same as matchPurchaseToPerson). A person with no purchase, or whose latest
 * purchase has no member type, is left unchanged.
 */
async function resyncIsStudent(clubId: string, personIds: Array<string | null | undefined>): Promise<void> {
  const scoped = createClubScopedClient(clubId);
  for (const personId of new Set(personIds.filter((p): p is string => !!p))) {
    const { data, error } = await scoped
      .from("purchase")
      .select("raw_member_type")
      .eq("person_id", personId)
      .order("purchased_at", { ascending: false })
      .limit(1);
    if (error) throw error;
    const type = (data as unknown as { raw_member_type: string | null }[] | null)?.[0]?.raw_member_type ?? null;
    if (type === null) continue;
    const { error: updateError } = await scoped
      .from("person")
      .update({ is_student: isStudentMemberType(type) })
      .eq("id", personId);
    if (updateError) throw updateError;
  }
}

async function resyncWithWarnings(
  clubId: string,
  ids: Array<string | null | undefined>,
  logCtx: Record<string, unknown>,
): Promise<string[] | undefined> {
  try {
    await hook("afterChange");
    await resyncIsStudent(clubId, ids);
    return undefined;
  } catch (err) {
    console.error("identity match: is_student sync failed", { clubId, ...logCtx }, err);
    return ["Saved, but the student status update failed. A person's student status may be out of date."];
  }
}

/** Moves a purchase to another person, or unmatches it, via change_purchase_match. */
export async function changePurchaseMatch(
  clubId: string,
  purchaseId: string,
  target: { personId: string } | { unmatched: true },
  by: string,
): Promise<ChangeMatchResult> {
  const scoped = createClubScopedClient(clubId);
  const { data, error } = await scoped
    .from("purchase")
    .select("id, person_id, match_status")
    .eq("id", purchaseId)
    .maybeSingle();
  if (error) throw error;
  const cur = data as unknown as { id: string; person_id: string | null; match_status: string } | null;
  if (!cur) throw new Error(PURCHASE_NOT_FOUND);

  const toPersonId = "personId" in target ? target.personId : null;
  const action = toPersonId === null ? "unmatch" : cur.person_id === null ? "match" : "rematch";

  const { data: result, error: rpcError } = await scoped.rpc("change_purchase_match", {
    target_club_id: clubId,
    p_purchase_id: purchaseId,
    p_to_person_id: toPersonId,
    p_expected_person_id: cur.person_id,
    p_expected_status: cur.match_status,
    p_action: action,
    actor: by,
  });
  if (rpcError) throw toKnownError(rpcError);

  const r = result as { event_id: string | null; from_person_id: string | null; to_person_id: string | null };
  if (!r.event_id) return { changed: false, eventId: null };

  const warnings = await resyncWithWarnings(clubId, [r.from_person_id, r.to_person_id], { purchaseId });
  return { changed: true, eventId: r.event_id, ...(warnings ? { warnings } : {}) };
}

/** Reverts one match event via undo_purchase_match_event. */
export async function undoPurchaseMatchEvent(
  clubId: string,
  eventId: string,
  by: string,
): Promise<{ warnings?: string[] }> {
  const scoped = createClubScopedClient(clubId);
  const { data, error } = await scoped.rpc("undo_purchase_match_event", {
    target_club_id: clubId,
    p_event_id: eventId,
    actor: by,
  });
  if (error) throw toKnownError(error);
  const r = data as { purchase_id: string; from_person_id: string | null; to_person_id: string | null };
  const warnings = await resyncWithWarnings(clubId, [r.from_person_id, r.to_person_id], { eventId });
  return warnings ? { warnings } : {};
}

/**
 * The purchase's newest match event that has not been undone (the SQL undo
 * rule): after undoing the latest change, the one before it becomes undoable.
 */
export async function latestUndoableEvent(
  clubId: string,
  purchaseId: string,
): Promise<{ id: string; action: string; at: string; by: string } | null> {
  const scoped = createClubScopedClient(clubId);
  const { data, error } = await scoped
    .from("purchase_match_event")
    .select("id, action, at, by_email")
    .eq("purchase_id", purchaseId)
    .is("undone_at", null)
    .order("at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1);
  if (error) throw error;
  const row = (data as unknown as { id: string; action: string; at: string; by_email: string }[] | null)?.[0];
  if (!row) return null;
  return { id: row.id, action: row.action, at: row.at, by: row.by_email };
}

/** Test-only seam: inject a failure at a named point. Unset (null) in production. */
export const __testing = {
  setHook(fn: ((point: HookPoint) => Promise<void>) | null): void {
    testHook = fn;
  },
};
