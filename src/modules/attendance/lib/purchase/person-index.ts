import { createClubScopedClient } from '@/modules/attendance/lib/supabase/club-scoped';
import { normalizeCidOrNull } from '@/modules/attendance/lib/utils';
import { namesCompatible } from '@/modules/attendance/lib/identity/name-compat';
import type { CidSource } from '@/modules/attendance/lib/identity/cid-rule';
import { RawPurchaseRow, MatchResult, isStudentMemberType } from './types';

export interface PersonIndex {
  byCid: Map<string, string>;
  byEmail: Map<string, string>;
  byName: Map<string, string[]>;
  nameById: Map<string, string>;
  cidById: Map<string, string | null>;
  cidSourceById: Map<string, CidSource | null>;
  // Keys shared by 2+ people. Removed from byCid/byEmail so they never match,
  // mirroring the old maybeSingle() error path (error ignored -> no match).
  ambiguousCids: Set<string>;
  ambiguousEmails: Set<string>;
}

export interface PersonIndexRow {
  id: string;
  cid: string | null;
  // Optional so callers building an index without trust data (matcher
  // fixtures) need not supply it; absent means unknown (null).
  cid_source?: CidSource | null;
  email: string | null;
  full_name: string;
}

function addUnique(
  map: Map<string, string>,
  ambiguous: Set<string>,
  key: string,
  id: string
): void {
  if (ambiguous.has(key)) return;
  if (map.has(key)) {
    map.delete(key);
    ambiguous.add(key);
  } else {
    map.set(key, id);
  }
}

export function buildPersonIndex(people: PersonIndexRow[]): PersonIndex {
  const index: PersonIndex = {
    byCid: new Map(),
    byEmail: new Map(),
    byName: new Map(),
    nameById: new Map(),
    cidById: new Map(),
    cidSourceById: new Map(),
    ambiguousCids: new Set(),
    ambiguousEmails: new Set(),
  };
  for (const p of people) {
    index.cidById.set(p.id, p.cid);
    index.cidSourceById.set(p.id, p.cid_source ?? null);
    const cid = normalizeCidOrNull(p.cid);
    if (cid) addUnique(index.byCid, index.ambiguousCids, cid, p.id);
    if (p.email) addUnique(index.byEmail, index.ambiguousEmails, p.email.toLowerCase(), p.id);
    index.nameById.set(p.id, p.full_name);
    const nameKey = p.full_name.trim().toLowerCase();
    if (nameKey) {
      const ids = index.byName.get(nameKey);
      if (ids) ids.push(p.id);
      else index.byName.set(nameKey, [p.id]);
    }
  }
  return index;
}

export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => Promise<T[]>,
  pageSize = 1000
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const page = await fetchPage(from, from + pageSize - 1);
    all.push(...page);
    if (page.length < pageSize) break;
  }
  return all;
}

export async function loadPersonIndex(clubId: string): Promise<PersonIndex> {
  const scoped = createClubScopedClient(clubId);
  const rows = await fetchAllPages<PersonIndexRow>(async (from, to) => {
    const { data, error } = await scoped
      .from('person')
      .select('id, cid, cid_source, email, full_name')
      .order('id')
      .range(from, to);
    if (error) throw new Error(`Failed to load people: ${error.message}`);
    return (data ?? []) as unknown as PersonIndexRow[];
  });
  return buildPersonIndex(rows);
}

// Matching rules (CID, student stop, email, unique-name suggestion), evaluated in memory.
export function matchAgainstIndex(row: RawPurchaseRow, index: PersonIndex): MatchResult {
  // Placeholders ("N/A", "-") are not CIDs: treated as no CID at all.
  const cid = normalizeCidOrNull(row.personCid);
  if (cid) {
    const id = index.byCid.get(cid);
    // A CID/email hit whose name shares nothing with the person is distrusted
    // (falls through, ending unmatched for an admin) -- see namesCompatible.
    if (id && namesCompatible(row.personName, index.nameById.get(id))) {
      return { personId: id, matchStatus: 'cid_matched' };
    }
  }

  // Students with a CID that didn't match stop here (no email/name fallback).
  if (cid && isStudentMemberType(row.memberType)) {
    return { matchStatus: 'unmatched' };
  }

  if (row.personEmail) {
    const id = index.byEmail.get(row.personEmail.toLowerCase());
    if (id && namesCompatible(row.personName, index.nameById.get(id))) {
      return { personId: id, matchStatus: 'email_matched' };
    }
  }

  if (row.personName) {
    const ids = index.byName.get(row.personName.trim().toLowerCase());
    // A name alone is too weak to count: it is saved as a suggestion only.
    if (ids && ids.length === 1) return { matchStatus: 'unmatched', suggestedPersonId: ids[0] };
  }

  return { matchStatus: 'unmatched' };
}
