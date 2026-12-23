import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteEventAction, saveEventAction } from "@/app/app/actions";
import { PlanWorkspace } from "@/components/plan/PlanWorkspace";
import { requireSession } from "@/server/db/session";
import { todayIso } from "@/server/env";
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
  return (
    <>
      <nav aria-label="Breadcrumb" className="no-print mx-auto max-w-page px-4 pt-6 text-sm sm:px-6">
        <Link href={home} className="text-accent underline underline-offset-4">{society.name}</Link>
        <span className="text-mute"> / {event.academicYear}</span>
      </nav>
      <PlanWorkspace
        planId={event.id}
        initial={event.content}
        today={todayIso()}
        origin={siteUrl()}
        homePath={home}
        remote={{ checklist: event.checklist, ...(editor ? { save: saveEventAction.bind(null, society.id, event.id) } : {}) }}
      />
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
