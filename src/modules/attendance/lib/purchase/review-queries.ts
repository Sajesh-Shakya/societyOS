import { createClubScopedClient } from "@/modules/attendance/lib/supabase/club-scoped";
import { escapeIlikePattern } from "@/modules/attendance/lib/utils";
import type { PurchaseRow } from "@/modules/attendance/components/purchase/purchases-table";

export type MatchEvidence = "cid" | "email" | "name" | "manual";

export interface PurchaseReviewRow extends PurchaseRow {
  personId: string | null;
  suggestedPersonId: string | null;
  suggestedPersonName: string | null;
  latestEvent: { id: string; action: string; at: string; by: string } | null;
  evidence: MatchEvidence | null;
}

const REVIEW_COLUMNS =
  "id, raw_person_name, raw_cid, raw_email, source, purchased_at, match_status, person_id, suggested_person_id, " +
  "product:product_id(name), person:person_id(full_name), suggested:person!purchase_suggested_person_club_fkey(full_name)";

/** At most this many people whose name matches the search are used to find their purchases. */
const MAX_PERSON_NAME_HITS = 200;

const EVIDENCE: Record<string, MatchEvidence> = {
  cid_matched: "cid",
  email_matched: "email",
  name_matched: "name",
  manual_matched: "manual",
};

type One<T> = T | T[] | null;
type RawReviewPurchase = {
  id: string;
  raw_person_name: string;
  raw_cid: string | null;
  raw_email: string | null;
  source: string;
  purchased_at: string;
  match_status: string;
  person_id: string | null;
  suggested_person_id: string | null;
  product: One<{ name: string }>;
  person: One<{ full_name: string }>;
  suggested: One<{ full_name: string }>;
};

// supabase-js types a to-one FK select as an array; it is always one row or none.
function one<T>(v: One<T>): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

/**
 * A value for a PostgREST logic-tree filter (.or()): double-quoted, so commas,
 * dots, parentheses and colons in user input stay literal; \ and " are
 * backslash-escaped inside the quotes.
 */
function quoteFilterValue(value: string): string {
  return `"${value.replace(/["\\]/g, (c) => `\\${c}`)}"`;
}

/** Latest un-undone match event per purchase, in one query for the whole page. */
async function latestEventsFor(
  clubId: string,
  purchaseIds: string[],
): Promise<Map<string, PurchaseReviewRow["latestEvent"]>> {
  const out = new Map<string, PurchaseReviewRow["latestEvent"]>();
  if (purchaseIds.length === 0) return out;
  const { data, error } = await createClubScopedClient(clubId)
    .from("purchase_match_event")
    .select("id, purchase_id, action, at, by_email")
    .in("purchase_id", purchaseIds)
    .is("undone_at", null)
    .order("at", { ascending: false })
    .order("id", { ascending: false });
  if (error) throw error;
  for (const e of (data ?? []) as unknown as { id: string; purchase_id: string; action: string; at: string; by_email: string }[]) {
    if (!out.has(e.purchase_id)) out.set(e.purchase_id, { id: e.id, action: e.action, at: e.at, by: e.by_email });
  }
  return out;
}

async function toReviewRows(clubId: string, raw: RawReviewPurchase[]): Promise<PurchaseReviewRow[]> {
  const events = await latestEventsFor(clubId, raw.map((p) => p.id));
  return raw.map((p) => ({
    id: p.id,
    rawPersonName: p.raw_person_name,
    rawCid: p.raw_cid,
    rawEmail: p.raw_email,
    productName: one(p.product)?.name ?? null,
    matchStatus: p.match_status,
    matchedPersonName: one(p.person)?.full_name ?? null,
    source: p.source,
    purchasedAt: p.purchased_at,
    personId: p.person_id,
    suggestedPersonId: p.suggested_person_id,
    suggestedPersonName: one(p.suggested)?.full_name ?? null,
    latestEvent: events.get(p.id) ?? null,
    evidence: EVIDENCE[p.match_status] ?? null,
  }));
}

/**
 * One page of this club's purchases for the review table, newest first.
 * `search` (trimmed; blank = no filter) matches the raw name, raw CID or raw
 * email, or the matched person's name, case-insensitively as a substring.
 * `needsReviewOnly` keeps unmatched purchases that have a saved suggestion.
 */
export async function listPurchasesForReview(
  clubId: string,
  opts: { search?: string; needsReviewOnly?: boolean; limit: number; offset: number },
): Promise<{ rows: PurchaseReviewRow[]; total: number }> {
  const scoped = createClubScopedClient(clubId);
  const search = opts.search?.trim().replace(/\s+/g, " ") ?? "";

  let orFilter: string | null = null;
  if (search) {
    const pattern = `%${escapeIlikePattern(search)}%`;
    const { data: people, error: peopleError } = await scoped
      .from("person")
      .select("id")
      .ilike("full_name", pattern)
      .limit(MAX_PERSON_NAME_HITS);
    if (peopleError) throw peopleError;
    const quoted = quoteFilterValue(pattern);
    const parts = ["raw_person_name", "raw_cid", "raw_email"].map((col) => `${col}.ilike.${quoted}`);
    const personIds = ((people ?? []) as unknown as { id: string }[]).map((p) => p.id);
    if (personIds.length > 0) parts.push(`person_id.in.(${personIds.join(",")})`);
    orFilter = parts.join(",");
  }

  let query = scoped.from("purchase").select(REVIEW_COLUMNS, { count: "exact" });
  if (opts.needsReviewOnly) query = query.eq("match_status", "unmatched").not("suggested_person_id", "is", null);
  if (orFilter) query = query.or(orFilter);
  const { data, error, count } = await query
    .order("purchased_at", { ascending: false })
    .order("id", { ascending: false })
    .range(opts.offset, opts.offset + opts.limit - 1);
  if (error) throw error;

  const rows = await toReviewRows(clubId, (data ?? []) as unknown as RawReviewPurchase[]);
  return { rows, total: count ?? rows.length };
}

/**
 * The page's default view: the latest `recent` purchases plus every unmatched
 * one (capped at `unmatchedCap`), so older unmatched rows can still be matched
 * by hand. Newest first, no duplicates.
 */
export async function listDefaultPurchasesForReview(
  clubId: string,
  recent = 20,
  unmatchedCap = 200,
): Promise<PurchaseReviewRow[]> {
  const scoped = createClubScopedClient(clubId);
  const [recentRes, unmatchedRes] = await Promise.all([
    scoped.from("purchase").select(REVIEW_COLUMNS).order("purchased_at", { ascending: false }).limit(recent),
    scoped
      .from("purchase")
      .select(REVIEW_COLUMNS)
      .eq("match_status", "unmatched")
      .order("purchased_at", { ascending: false })
      .limit(unmatchedCap),
  ]);
  if (recentRes.error) throw recentRes.error;
  if (unmatchedRes.error) throw unmatchedRes.error;
  const byId = new Map<string, RawReviewPurchase>();
  for (const rows of [recentRes.data, unmatchedRes.data]) {
    for (const row of (rows ?? []) as unknown as RawReviewPurchase[]) byId.set(row.id, row);
  }
  const merged = [...byId.values()].sort((a, b) => b.purchased_at.localeCompare(a.purchased_at));
  return toReviewRows(clubId, merged);
}
