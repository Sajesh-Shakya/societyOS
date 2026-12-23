import "server-only";
import type { PlanContent } from "@/domain/event";
import { evaluatePlan, type Checklist } from "@/domain/plan-eval";
import { checklistAfterRequest, requestAfterEvent, suggestRequests } from "@/domain/processes/event-requests";
import type { Session } from "./db/session";
import { todayIso } from "./env";
import { listEventRequests, patchRequest, type SavedRequest } from "./store/requests";
import { getEvent, updateEvent, type Society } from "./store/workspace";

/**
 * After an event is saved: requests linked to it that are still being prepared follow its new date,
 * lead-time case and checklist. Best effort: a failure here never fails the save that triggered it.
 */
export async function syncRequestsFromEvent(session: Session, society: Society, eventId: string, content: PlanContent, checklist: Checklist): Promise<number> {
  try {
    const linked = await listEventRequests(session, society.id, eventId);
    if (linked.length === 0) return 0;
    const today = todayIso();
    const evaluation = evaluatePlan(content, checklist, today);
    if (!evaluation) return 0;
    const plan = suggestRequests(content.facts, evaluation);
    let changed = 0;
    for (const request of linked) {
      const patch = requestAfterEvent(request, content.facts, plan, checklist[request.processId]?.status, today);
      if (patch && (await patchRequest(session, request, patch))) changed += 1;
    }
    return changed;
  } catch {
    return 0;
  }
}

/**
 * After a linked request changes status: the event's checklist row for the same submission follows,
 * so the plan and the request never disagree about whether it has gone in. Best effort.
 */
export async function syncEventFromRequest(session: Session, society: Society, request: Pick<SavedRequest, "eventId" | "processId" | "status">): Promise<boolean> {
  if (!request.eventId) return false;
  try {
    const event = await getEvent(session, society.id, request.eventId);
    const evaluation = event ? evaluatePlan(event.content, event.checklist, todayIso()) : null;
    if (!event || !evaluation) return false;
    const entry = checklistAfterRequest(request.processId, request.status, evaluation, event.checklist[request.processId]);
    return entry ? updateEvent(session, society, event.id, event.content, { ...event.checklist, [request.processId]: entry }) : false;
  } catch {
    return false;
  }
}
