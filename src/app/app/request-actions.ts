"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { evaluatePlan } from "@/domain/plan-eval";
import { eventRequestTitle, suggestRequests } from "@/domain/processes/event-requests";
import { getProcess } from "@/domain/processes/registry";
import { RequestInputSchema } from "@/domain/processes/request";
import { requireSession } from "@/server/db/session";
import { todayIso } from "@/server/env";
import { syncEventFromRequest } from "@/server/event-requests";
import { createRequest, deleteRequest, getRequest, listEventRequests, saveAnswers, updateRequest } from "@/server/store/requests";
import { canEdit, getEvent, getSociety } from "@/server/store/workspace";
import type { FormState } from "./actions";

const text = (form: FormData, key: string): string => {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
};

const parseForm = (form: FormData, processId: string) =>
  RequestInputSchema.safeParse({
    processId,
    title: text(form, "title"),
    neededBy: text(form, "neededBy"),
    variant: text(form, "variant"),
    status: text(form, "status") || "preparing",
    submittedOn: text(form, "submittedOn"),
    reference: text(form, "reference"),
    notes: text(form, "notes"),
  });

const firstError = (parsed: ReturnType<typeof parseForm>): string =>
  parsed.success ? "" : (parsed.error.issues[0]?.message ?? "Check the form and try again.");

export async function createRequestAction(societyId: string, _prev: FormState, form: FormData): Promise<FormState> {
  const session = await requireSession(`/app/s/${societyId}/requests/new`);
  const society = await getSociety(session, societyId);
  if (!society) redirect("/app");
  if (!canEdit(society.role)) return { error: "Viewers cannot add requests." };
  const parsed = parseForm(form, text(form, "processId"));
  if (!parsed.success) return { error: firstError(parsed) };
  let id: string | null;
  try {
    id = await createRequest(session, society, parsed.data);
  } catch {
    return { error: "Something went wrong. Please try again." };
  }
  if (!id) return { error: "Choose a process from the list." };
  revalidatePath(`/app/s/${society.id}`);
  redirect(`/app/s/${society.id}/requests/${id}`);
}

export async function updateRequestAction(societyId: string, requestId: string, _prev: FormState, form: FormData): Promise<FormState> {
  const session = await requireSession(`/app/s/${societyId}/requests/${requestId}`);
  const society = await getSociety(session, societyId);
  if (!society) redirect("/app");
  if (!canEdit(society.role)) return { error: "You have view access, so changes are not saved." };
  const existing = await getRequest(session, society.id, requestId);
  if (!existing) return { error: "This request no longer exists." };
  const parsed = parseForm(form, existing.processId);
  if (!parsed.success) return { error: firstError(parsed) };
  try {
    if (!(await updateRequest(session, society.id, requestId, parsed.data))) return { error: "This request no longer exists." };
  } catch {
    return { error: "Not saved. Please try again." };
  }
  if (existing.eventId && parsed.data.status !== existing.status) {
    const synced = await syncEventFromRequest(session, society, { eventId: existing.eventId, processId: existing.processId, status: parsed.data.status });
    if (synced) revalidatePath(`/app/s/${society.id}/events/${existing.eventId}`);
  }
  revalidatePath(`/app/s/${society.id}`);
  revalidatePath(`/app/s/${society.id}/requests/${requestId}`);
  return { notice: "Saved." };
}

export async function deleteRequestAction(societyId: string, requestId: string): Promise<void> {
  const session = await requireSession(`/app/s/${societyId}`);
  const society = await getSociety(session, societyId);
  if (!society) redirect("/app");
  if (canEdit(society.role)) await deleteRequest(session, society.id, requestId);
  revalidatePath(`/app/s/${society.id}`);
  redirect(`/app/s/${society.id}`);
}

/** Saves the prepared answers for a request's union form. Nothing is sent to the union. */
export async function saveAnswersAction(societyId: string, requestId: string, formId: string, answers: unknown): Promise<FormState> {
  const session = await requireSession(`/app/s/${societyId}/requests/${requestId}/pack`);
  const society = await getSociety(session, societyId);
  if (!society) redirect("/app");
  if (!canEdit(society.role)) return { error: "You have view access, so changes are not saved." };
  const request = await getRequest(session, society.id, requestId);
  if (!request) return { error: "This request no longer exists." };
  try {
    if (!(await saveAnswers(session, request, formId, answers))) return { error: "This form cannot be used for this request." };
  } catch {
    return { error: "Not saved. Please try again." };
  }
  revalidatePath(`/app/s/${society.id}/requests/${requestId}`);
  revalidatePath(`/app/s/${society.id}/requests/${requestId}/pack`);
  return { notice: "Saved. Nothing has been sent to the union." };
}

/**
 * Starts tracking one of the union requests an event needs. The process must be one the event's own
 * facts call for or offer, and the dates come from the plan, so nothing is taken from the browser.
 */
export async function trackEventRequestAction(societyId: string, eventId: string, processId: string): Promise<void> {
  const back = `/app/s/${societyId}/events/${eventId}`;
  const session = await requireSession(back);
  const society = await getSociety(session, societyId);
  if (!society) redirect("/app");
  const event = canEdit(society.role) ? await getEvent(session, society.id, eventId) : null;
  const evaluation = event ? evaluatePlan(event.content, event.checklist, todayIso()) : null;
  if (!event || !evaluation) redirect(back);
  const plan = suggestRequests(event.content.facts, evaluation);
  const needed = plan.needed.find((n) => n.processId === processId);
  const process = needed || plan.optional.some((o) => o.processId === processId) ? getProcess(processId) : undefined;
  if (!process) redirect(back);

  const linked = async () => (await listEventRequests(session, society.id, event.id)).find((r) => r.processId === process.id);
  const existing = await linked();
  if (existing) redirect(`/app/s/${society.id}/requests/${existing.id}`);

  const parsed = RequestInputSchema.safeParse({
    processId: process.id,
    title: eventRequestTitle(process.title, event.content.facts.title),
    neededBy: needed ? (needed.neededBy ?? "") : (event.content.facts.eventDate ?? ""),
    variant: needed?.variant ?? "",
    status: "preparing",
    submittedOn: "",
  });
  // An event dated outside the years requests accept is tracked without a date rather than refused.
  const input = parsed.success ? parsed.data : RequestInputSchema.parse({ processId: process.id, title: eventRequestTitle(process.title, event.content.facts.title), neededBy: "", status: "preparing", submittedOn: "" });
  let id: string | null = null;
  try {
    id = await createRequest(session, society, input, event.id);
  } catch {
    // Two people tracked it at once: the database keeps one, so open that one.
    id = (await linked().catch(() => undefined))?.id ?? null;
  }
  revalidatePath(`/app/s/${society.id}`);
  revalidatePath(back);
  redirect(id ? `/app/s/${society.id}/requests/${id}` : back);
}
