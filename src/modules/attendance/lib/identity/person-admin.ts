import { createClubScopedClient } from "@/modules/attendance/lib/supabase/club-scoped";
import { getOutstandingDebt } from "@/modules/attendance/lib/debt/calculator";
import { parsePersonName } from "@/modules/attendance/lib/identity/person-name";

// Edit a person's name, and archive / restore them. Plain module (not
// "use server"); the admin-gated wrappers are in lib/identity/actions.ts.
// Every change writes a person_edit_log row.

export const PERSON_NOT_FOUND = "Person not found";
export const PERSON_HAS_DEBT = "Person has outstanding debt";

type LogAction = "rename" | "archive" | "unarchive";

async function loadPerson(clubId: string, personId: string) {
  const scoped = createClubScopedClient(clubId);
  const { data, error } = await scoped
    .from("person")
    .select("id, full_name, archived_at")
    .eq("id", personId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error(PERSON_NOT_FOUND);
  return data as unknown as { id: string; full_name: string; archived_at: string | null };
}

async function log(
  clubId: string,
  personId: string,
  action: LogAction,
  oldValue: string | null,
  newValue: string | null,
  by: string,
): Promise<void> {
  const scoped = createClubScopedClient(clubId);
  const { error } = await scoped.from("person_edit_log").insert({
    person_id: personId,
    action,
    old_value: oldValue,
    new_value: newValue,
    edited_by: by,
  });
  if (error) throw error;
}

/** Renames a person. Throws PERSON_NOT_FOUND or the name-validation message. */
export async function renamePerson(
  clubId: string,
  personId: string,
  rawName: string,
  by: string,
): Promise<{ fullName: string }> {
  const parsed = parsePersonName(rawName);
  if (!parsed.ok) throw new Error(parsed.error);
  const person = await loadPerson(clubId, personId);
  if (person.full_name === parsed.name) return { fullName: parsed.name };

  const scoped = createClubScopedClient(clubId);
  const { error } = await scoped.from("person").update({ full_name: parsed.name }).eq("id", personId);
  if (error) throw error;
  await log(clubId, personId, "rename", person.full_name, parsed.name, by);
  return { fullName: parsed.name };
}

/**
 * Archives a person (hidden from the people review and name search; still
 * matched by purchase/CSV matching). Refused while they owe anything, as the
 * person.archived_at column was designed ("zero-debt only").
 */
export async function archivePerson(clubId: string, personId: string, by: string): Promise<void> {
  const person = await loadPerson(clubId, personId);
  if (person.archived_at) return;
  if ((await getOutstandingDebt(personId)) > 0) throw new Error(PERSON_HAS_DEBT);

  const scoped = createClubScopedClient(clubId);
  const { data, error } = await scoped
    .from("person")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", personId)
    .is("archived_at", null)
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) return; // someone else archived them first
  await log(clubId, personId, "archive", null, null, by);
}

export async function unarchivePerson(clubId: string, personId: string, by: string): Promise<void> {
  const person = await loadPerson(clubId, personId);
  if (!person.archived_at) return;

  const scoped = createClubScopedClient(clubId);
  const { data, error } = await scoped
    .from("person")
    .update({ archived_at: null })
    .eq("id", personId)
    .not("archived_at", "is", null)
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) return;
  await log(clubId, personId, "unarchive", null, null, by);
}

export interface ArchivedPerson {
  id: string;
  fullName: string;
  email: string | null;
  archivedAt: string;
}

export async function listArchivedPeople(clubId: string): Promise<ArchivedPerson[]> {
  const scoped = createClubScopedClient(clubId);
  const { data, error } = await scoped
    .from("person")
    .select("id, full_name, email, archived_at")
    .not("archived_at", "is", null)
    .order("archived_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return ((data ?? []) as unknown as Array<{ id: string; full_name: string; email: string | null; archived_at: string }>).map(
    (r) => ({ id: r.id, fullName: r.full_name, email: r.email, archivedAt: r.archived_at }),
  );
}
