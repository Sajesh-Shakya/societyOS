import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteEventAction, saveEventAction } from "@/app/app/actions";
import { trackEventRequestAction } from "@/app/app/request-actions";
import { EventRequestsList, type TrackedRequest } from "@/components/processes/EventRequests";
import { PlanWorkspace } from "@/components/plan/PlanWorkspace";
import { evaluatePlan } from "@/domain/plan-eval";
import { suggestRequests } from "@/domain/processes/event-requests";
import { trackRequest } from "@/domain/processes/request";
import { getRulebook } from "@/domain/rules/registry";
import { requireSession } from "@/server/db/session";
import { todayIso } from "@/server/env";
import { listRequests } from "@/server/store/requests";
import { canEdit, getEvent, getSociety } from "@/server/store/workspace";
import { siteUrl } from "@/site";

export default async function EventPage({ params }: { params: Promise<{ societyId: string; eventId: string }> }) {
  const { societyId, eventId } = await params;
  const session = await requireSession(`/app/s/${societyId}/events/${eventId}`);
  const society = await getSociety(session, societyId);
  const event = society ? await getEvent(session, society.id, eventId) : null;
  if (!society || !event) notFound();
  const home = `/app/s/${society.id}`;
  const editor = canEdit(society.role);
  const today = todayIso();
  const evaluation = evaluatePlan(event.content, event.checklist, today);
  const plan = evaluation ? suggestRequests(event.content.facts, evaluation) : { needed: [], optional: [] };
  const calendar = getRulebook(society.universityId)?.calendar;
  const tracked: Record<string, TrackedRequest> = {};
  if (plan.needed.length + plan.optional.length > 0) {
    for (const r of await listRequests(session, society.id)) {
      if (r.eventId === event.id) tracked[r.processId] = { id: r.id, state: trackRequest(r.process, r, today, calendar).state };
    }
  }
  return (
    <>
      <nav aria-label="Breadcrumb" className="no-print mx-auto max-w-page px-4 pt-6 text-sm sm:px-6">
        <Link href={home} className="text-accent underline underline-offset-4">{society.name}</Link>
        <span className="text-mute"> / {event.academicYear}</span>
      </nav>
      <PlanWorkspace
        planId={event.id}
        initial={event.content}
        today={today}
        origin={siteUrl()}
        homePath={home}
        remote={{ checklist: event.checklist, ...(editor ? { save: saveEventAction.bind(null, society.id, event.id) } : {}) }}
      />
      {plan.needed.length + plan.optional.length > 0 ? (
        <section aria-labelledby="event-requests-h" className="no-print mx-auto max-w-page px-4 pb-12 sm:px-6">
          <h2 id="event-requests-h" className="font-serif text-2xl font-medium">Union requests for this event</h2>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-mute">
            Worked out from the saved event details. Track one to get its submit-by date, reminders and a prepared form.
          </p>
          <div className="mt-4">
            <EventRequestsList
              plan={plan}
              workspace={{
                societyId: society.id,
                tracked,
                ...(editor ? { track: (processId: string) => trackEventRequestAction.bind(null, society.id, event.id, processId) } : {}),
              }}
            />
          </div>
        </section>
      ) : null}
      {editor ? (
        <form action={deleteEventAction.bind(null, society.id, event.id)} className="no-print mx-auto max-w-page px-4 pb-12 sm:px-6">
          <details className="border-t border-line pt-4">
            <summary className="cursor-pointer text-sm font-medium text-mute">Delete this event</summary>
            <p className="mt-2 text-sm text-mute">This removes the plan for the whole committee and cannot be undone.</p>
            <button type="submit" className="btn-secondary mt-3 border-stop text-stop">Delete event</button>
          </details>
        </form>
      ) : null}
    </>
  );
}
