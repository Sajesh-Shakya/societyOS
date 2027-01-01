import { createClubScopedClient } from "@/modules/attendance/lib/supabase/club-scoped";
import { escapeIlikePattern, normalizeCidOrNull } from "@/modules/attendance/lib/utils";
import { decideCidEvidence, type CidSource } from "@/modules/attendance/lib/identity/cid-rule";
import { matchPurchaseToPerson, PERSON_NOT_FOUND, PURCHASE_NOT_FOUND, PURCHASE_NOT_UNMATCHED } from "@/modules/attendance/lib/identity/match-purchase";

export type CidEffect = "set" | "overwrite" | "flag" | "ignore" | "confirm" | "none";

export interface PersonSuggestion {
  personId: string;
  fullName: string;
  email: string;
  cid: string | null;
  cidSource: CidSource | null;
  cidEffect: CidEffect;
}

type PersonRow = { id: string; full_name: string; email: string; cid: string | null; cid_source: CidSource | null };

const PERSON_COLUMNS = "id, full_name, email, cid, cid_source";
const MAX_SUGGESTIONS = 5;

/**
 * Likely people for an unmatched purchase, for the manual-match panel: the
 * purchase's saved suggestion first (skipped when archived or gone), then exact (case-insensitive) email matches first, then a full-name match only
 * when exactly one person in the club has that name, then close spellings of
 * the name (search_person_by_name, pg_trgm similarity), de-duplicated, at
 * most MAX_SUGGESTIONS in all. `cidEffect` previews
 * what adopting the purchase's CID would do (display only; the write path
 * re-decides with fresh data).
 */
export async function suggestPersonsForPurchase(clubId: string, purchaseId: string): Promise<PersonSuggestion[]> {
  const scoped = createClubScopedClient(clubId);

  const { data: purchaseData, error: purchaseError } = await scoped
    .from("purchase")
    .select("raw_person_name, raw_email, raw_cid, suggested_person_id")
    .eq("id", purchaseId)
    .maybeSingle();
  if (purchaseError) throw purchaseError;
  const purchase = purchaseData as unknown as {
    raw_person_name: string | null;
    raw_email: string | null;
    raw_cid: string | null;
    suggested_person_id: string | null;
  } | null;
  if (!purchase) throw new Error(PURCHASE_NOT_FOUND);

  const candidates: PersonRow[] = [];
  if (purchase.suggested_person_id) {
    const { data, error } = await scoped
      .from("person")
      .select(PERSON_COLUMNS)
      .eq("id", purchase.suggested_person_id)
      .is("archived_at", null)
      .maybeSingle();
    if (error) throw error;
    if (data) candidates.push(data as unknown as PersonRow);
  }
  const email = purchase.raw_email?.trim();
  if (email) {
    const { data, error } = await scoped
      .from("person")
      .select(PERSON_COLUMNS)
      .ilike("email", escapeIlikePattern(email))
      .order("full_name")
      .limit(5);
    if (error) throw error;
    for (const p of (data ?? []) as unknown as PersonRow[]) {
      if (!candidates.some((c) => c.id === p.id)) candidates.push(p);
    }
  }

  const name = purchase.raw_person_name?.trim().replace(/\s+/g, " ");
  if (name) {
    const { data, error } = await scoped
      .from("person")
      .select(PERSON_COLUMNS)
      .ilike("full_name", escapeIlikePattern(name))
      .limit(2);
    if (error) throw error;
    const byName = (data ?? []) as unknown as PersonRow[];
    if (byName.length === 1 && !candidates.some((c) => c.id === byName[0].id)) candidates.push(byName[0]);

    if (candidates.length < MAX_SUGGESTIONS) {
      const { data: fuzzyData, error: fuzzyError } = await scoped.rpc("search_person_by_name", {
        search_query: name,
        match_limit: MAX_SUGGESTIONS,
      });
      if (fuzzyError) throw fuzzyError;
      const fuzzyIds = ((fuzzyData ?? []) as Array<{ id: string }>)
        .map((r) => r.id)
        .filter((id) => !candidates.some((c) => c.id === id))
        .slice(0, MAX_SUGGESTIONS - candidates.length);
      if (fuzzyIds.length > 0) {
        // The RPC does not return cid_source; read the full rows (club-scoped) in its order.
        const { data: rows, error: rowsError } = await scoped.from("person").select(PERSON_COLUMNS).in("id", fuzzyIds);
        if (rowsError) throw rowsError;
        const byId = new Map(((rows ?? []) as unknown as PersonRow[]).map((p) => [p.id, p]));
        for (const id of fuzzyIds) {
          const p = byId.get(id);
          if (p) candidates.push(p);
        }
      }
    }
  }
  candidates.splice(MAX_SUGGESTIONS);

  const cid = normalizeCidOrNull(purchase.raw_cid);
  let holderId: string | null = null;
  if (cid && candidates.length > 0) {
    const { data, error } = await scoped.from("person").select("id").eq("cid", cid).limit(1);
    if (error) throw error;
    holderId = ((data ?? []) as unknown as Array<{ id: string }>)[0]?.id ?? null;
  }

  return candidates.map((p) => ({
    personId: p.id,
    fullName: p.full_name,
    email: p.email,
    cid: p.cid,
    cidSource: p.cid_source,
    cidEffect: cid
      ? decideCidEvidence(
          { cid: p.cid, source: p.cid_source },
          { cid, source: "purchase" },
          holderId && holderId !== p.id ? { personId: holderId } : null,
        ).kind
      : "none",
  }));
}


/**
 * Other unmatched purchases in the club that look like the same buyer as
 * `purchaseId`: same trimmed, case-insensitive name AND (same email when the
 * purchase has one, or the same valid CID when it has one). Placeholder CIDs
 * ("N/A") are not identity keys. Returns purchase ids, excluding `purchaseId`.
 */
export async function findSameNameUnmatched(clubId: string, purchaseId: string): Promise<string[]> {
  const scoped = createClubScopedClient(clubId);
  const { data: srcData, error: srcError } = await scoped
    .from("purchase")
    .select("raw_person_name, raw_email, raw_cid")
    .eq("id", purchaseId)
    .maybeSingle();
  if (srcError) throw srcError;
  const src = srcData as unknown as { raw_person_name: string | null; raw_email: string | null; raw_cid: string | null } | null;
  if (!src) throw new Error(PURCHASE_NOT_FOUND);

  const name = src.raw_person_name?.trim().toLowerCase();
  const email = src.raw_email?.trim().toLowerCase() || null;
  const cid = normalizeCidOrNull(src.raw_cid);
  if (!name || (!email && !cid)) return [];

  const { data, error } = await scoped
    .from("purchase")
    .select("id, raw_person_name, raw_email, raw_cid")
    .eq("match_status", "unmatched")
    .neq("id", purchaseId)
    .ilike("raw_person_name", `%${escapeIlikePattern(name)}%`)
    .limit(1000);
  if (error) throw error;
  const rows = (data ?? []) as unknown as Array<{
    id: string;
    raw_person_name: string | null;
    raw_email: string | null;
    raw_cid: string | null;
  }>;
  return rows
    .filter((r) => r.raw_person_name?.trim().toLowerCase() === name)
    .filter(
      (r) =>
        (email !== null && r.raw_email?.trim().toLowerCase() === email) ||
        (cid !== null && normalizeCidOrNull(r.raw_cid) === cid),
    )
    .map((r) => r.id);
}

/**
 * Hand-matches every purchase from findSameNameUnmatched to `personId`
 * (adoptCid: false; one event each). A purchase matched by someone else in the
 * meantime is skipped; any other per-purchase error is counted in `failed` and
 * the batch carries on. Throws PERSON_NOT_FOUND up front for an unknown person.
 * `match` is injectable for tests.
 */
export async function matchSameNameUnmatched(
  clubId: string,
  purchaseId: string,
  personId: string,
  by: string,
  match: typeof matchPurchaseToPerson = matchPurchaseToPerson,
): Promise<{ matched: number; failed: number }> {
  const { data: person, error: personError } = await createClubScopedClient(clubId)
    .from("person")
    .select("id")
    .eq("id", personId)
    .maybeSingle();
  if (personError) throw personError;
  if (!person) throw new Error(PERSON_NOT_FOUND);

  const ids = await findSameNameUnmatched(clubId, purchaseId);
  let matched = 0;
  let failed = 0;
  for (const id of ids) {
    try {
      await match(clubId, id, personId, { adoptCid: false }, by);
      matched++;
    } catch (err) {
      if (err instanceof Error && (err.message === PURCHASE_NOT_UNMATCHED || err.message === PURCHASE_NOT_FOUND)) continue;
      console.error("identity match: same-name batch item failed", { clubId, purchaseId: id, personId }, err);
      failed++;
    }
  }
  return { matched, failed };
}
