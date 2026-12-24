import "server-only";
import { AnswersSchema, cleanAnswers } from "@/domain/forms/check";
import { getForm } from "@/domain/forms/registry";
import type { Answers, FormDefinition } from "@/domain/forms/types";
import { getProcess } from "@/domain/processes/registry";
import { RequestInputSchema, type RequestInput } from "@/domain/processes/request";
import type { ProcessDefinition } from "@/domain/processes/types";
import type { Session } from "../db/session";
import { isUuid, type Society } from "./workspace";

/**
 * Union requests a society is tracking. Every call uses the signed-in user's client, so RLS decides
 * what they can read and write.
 */
export interface SavedRequest extends RequestInput {
  id: string;
  societyId: string;
  process: ProcessDefinition;
  /** The society event this request is for, if any. */
  eventId: string | null;
  /** The union form being prepared, when one has been started, with its cleaned answers. */
  form: FormDefinition | null;
  answers: Answers;
  /** ISO date the request was first tracked. */
  createdOn: string;
}

const COLUMNS = "id, society_id, process_id, title, needed_by, status, submitted_on, reference, notes, variant, form_id, answers, event_id, created_at";

const fail = (what: string, code?: string): never => {
  throw new Error(`${what} (${code ?? "no row"})`);
};

/** Null for a row this version cannot read, e.g. a process that has since been removed. */
export function toRequest(row: Record<string, unknown>): SavedRequest | null {
  const parsed = RequestInputSchema.safeParse({
    processId: row.process_id,
    title: row.title,
    neededBy: row.needed_by,
    variant: row.variant ?? "",
    status: row.status,
    submittedOn: row.submitted_on,
    reference: row.reference,
    notes: row.notes,
  });
  if (!parsed.success) return null;
  const process = getProcess(parsed.data.processId);
  if (!process) return null;
  // A form is only trusted if it still exists and belongs to this request's process.
  const stored = typeof row.form_id === "string" ? getForm(row.form_id) : undefined;
  const form = stored?.processIds.includes(process.id) ? stored : null;
  return {
    ...parsed.data,
    id: row.id as string,
    societyId: row.society_id as string,
    process,
    eventId: typeof row.event_id === "string" ? row.event_id : null,
    form,
    answers: form ? cleanAnswers(form, row.answers) : {},
    createdOn: typeof row.created_at === "string" ? row.created_at.slice(0, 10) : "",
  };
}

const columns = (input: RequestInput) => ({
  title: input.title,
  needed_by: input.neededBy,
  variant: input.variant,
  status: input.status,
  submitted_on: input.submittedOn,
  reference: input.reference,
  notes: input.notes,
});

export async function listRequests({ db }: Session, societyId: string): Promise<SavedRequest[]> {
  const { data, error } = await db.from("requests").select(COLUMNS).eq("society_id", societyId).order("created_at").limit(500);
  if (error) fail("Could not list requests", error.code);
  return (data ?? []).flatMap((row) => toRequest(row) ?? []);
}

export async function getRequest({ db }: Session, societyId: string, requestId: string): Promise<SavedRequest | null> {
  if (!isUuid(societyId) || !isUuid(requestId)) return null;
  const { data, error } = await db.from("requests").select(COLUMNS).eq("id", requestId).eq("society_id", societyId).maybeSingle();
  if (error) fail("Could not load request", error.code);
  return data ? toRequest(data) : null;
}

/** Null when the process belongs to another union. */
export async function createRequest({ db, user }: Session, society: Society, input: RequestInput, eventId: string | null = null): Promise<string | null> {
  if (getProcess(input.processId)?.universityId !== society.universityId) return null;
  if (eventId !== null && !isUuid(eventId)) return null;
  const { data, error } = await db
    .from("requests")
    .insert({ ...columns(input), society_id: society.id, process_id: input.processId, created_by: user.id, ...(eventId ? { event_id: eventId } : {}) })
    .select("id")
    .single();
  if (error || !data) fail("Could not save request", error?.code);
  return data!.id as string;
}

/** False when RLS let no row through: the request is gone or the user may not edit it. */
export async function updateRequest({ db }: Session, societyId: string, requestId: string, input: RequestInput): Promise<boolean> {
  if (!isUuid(requestId)) return false;
  const { data, error } = await db.from("requests").update(columns(input)).eq("id", requestId).eq("society_id", societyId).select("id");
  if (error) fail("Could not save request", error.code);
  return (data ?? []).length === 1;
}

export async function deleteRequest({ db }: Session, societyId: string, requestId: string): Promise<boolean> {
  if (!isUuid(requestId)) return false;
  const { data, error } = await db.from("requests").delete().eq("id", requestId).eq("society_id", societyId).select("id");
  if (error) fail("Could not delete request", error.code);
  return (data ?? []).length === 1;
}

/**
 * Saves prepared answers for a request's union form. Files and personal-data fields are stripped
 * first, so they never reach the database. False when the form is not one this request can use.
 */
export async function saveAnswers({ db }: Session, request: SavedRequest, formId: string, raw: unknown): Promise<boolean> {
  const form = getForm(formId);
  if (!form || !form.processIds.includes(request.processId)) return false;
  // Cleaning shapes the answers to the form; the schema is the boundary check on what gets stored.
  const answers = AnswersSchema.safeParse(cleanAnswers(form, raw));
  if (!answers.success) return false;
  const { data, error } = await db
    .from("requests")
    .update({ form_id: form.id, answers: answers.data })
    .eq("id", request.id)
    .eq("society_id", request.societyId)
    .select("id");
  if (error) fail("Could not save answers", error.code);
  return (data ?? []).length === 1;
}

/** The requests linked to one event. Queried directly, so a busy society's other requests never hide them. */
export async function listEventRequests({ db }: Session, societyId: string, eventId: string): Promise<SavedRequest[]> {
  if (!isUuid(societyId) || !isUuid(eventId)) return [];
  const { data, error } = await db.from("requests").select(COLUMNS).eq("society_id", societyId).eq("event_id", eventId).order("created_at").limit(100);
  if (error) fail("Could not list requests", error.code);
  return (data ?? []).flatMap((row) => toRequest(row) ?? []);
}

/**
 * Changes a linked request's dates or status to follow its event. Only the changed columns are
 * written, and only while the request still has the status it was read with, so an edit someone saved
 * in the meantime is never undone. The merged result is validated like any other edit.
 */
export async function patchRequest(
  { db }: Session,
  request: SavedRequest,
  patch: Partial<Pick<RequestInput, "neededBy" | "variant" | "status" | "submittedOn">>,
): Promise<boolean> {
  const { processId, title, neededBy, variant, status, submittedOn, reference, notes } = request;
  const parsed = RequestInputSchema.safeParse({ processId, title, neededBy, variant, status, submittedOn, reference, notes, ...patch });
  if (!parsed.success) return false;
  const all = columns(parsed.data);
  const changed: Partial<typeof all> = {};
  if ("neededBy" in patch) changed.needed_by = all.needed_by;
  if ("variant" in patch) changed.variant = all.variant;
  if ("status" in patch) changed.status = all.status;
  if ("submittedOn" in patch) changed.submitted_on = all.submitted_on;
  const { data, error } = await db.from("requests").update(changed).eq("id", request.id).eq("society_id", request.societyId).eq("status", request.status).select("id");
  if (error) fail("Could not save request", error.code);
  return (data ?? []).length === 1;
}
