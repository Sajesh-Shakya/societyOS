import Link from "next/link";
import { notFound } from "next/navigation";
import { cloneEventAction } from "@/app/app/actions";
import { KeyDateList, RequestStatePill } from "@/components/processes/ProcessParts";
import { StatusPill } from "@/components/ui/badges";
import { evaluatePlan, isOutstanding } from "@/domain/plan-eval";
import { processesFor, upcomingKeyDates } from "@/domain/processes/registry";
import { attentionDate, compareTracking, trackRequest } from "@/domain/processes/request";
import { formatLongDate } from "@/domain/rules/presets";
import { getRulebook } from "@/domain/rules/registry";
import { requireSession } from "@/server/db/session";
import { todayIso } from "@/server/env";
import { listRequests } from "@/server/store/requests";
import { canEdit, getSociety, listEvents } from "@/server/store/workspace";

export default async function SocietyPage({ params }: { params: Promise<{ societyId: string }> }) {
  const { societyId } = await params;
  const session = await requireSession(`/app/s/${societyId}`);
  const society = await getSociety(session, societyId);
  if (!society) notFound();
  const events = await listEvents(session, society.id);
  const today = todayIso();
  const years = [...new Set(events.map((e) => e.academicYear))].sort().reverse();
  const rulebook = getRulebook(society.universityId);
  const body = rulebook?.bodies.find((b) => b.id === society.bodyId);
  const editor = canEdit(society.role);
  const hasProcesses = processesFor(society.universityId).length > 0;
  const requests = hasProcesses
    ? (await listRequests(session, society.id))
        .map((r) => ({ request: r, tracking: trackRequest(r.process, r, today, rulebook?.calendar) }))
        .sort((a, b) => compareTracking(a.tracking, b.tracking))
    : [];
  const keyDates = upcomingKeyDates(society.universityId, today, 5);

  return (
    <div data-union={society.universityId} className="page py-8 sm:py-12">
      <p className="eyebrow">
        {rulebook?.name}
        {body && rulebook && rulebook.bodies.length > 1 ? ` · ${body.name}` : ""}
      </p>
      <h1 className="mt-3 break-words page-title">{society.name}</h1>
      <div className="mt-5 flex flex-wrap gap-3">
        {editor ? <Link href={`/app/s/${society.id}/new`} className="btn-primary">Plan an event</Link> : null}
        <Link href={`/app/s/${society.id}/board`} className="btn-secondary">Board</Link>
        <Link href={`/app/s/${society.id}/attendance`} className="btn-secondary">Attendance</Link>
        {editor && hasProcesses ? <Link href={`/app/s/${society.id}/requests/new`} className="btn-secondary">Track a union request</Link> : null}
        {hasProcesses ? <Link href={`/app/s/${society.id}/year`} className="btn-secondary">Committee year and handover</Link> : null}
        <Link href={`/app/s/${society.id}/members`} className="btn-secondary">Admins &amp; members</Link>
      </div>

      {hasProcesses ? (
        <section aria-labelledby="requests-heading" className="mt-10">
          <h2 id="requests-heading" className="text-xl font-semibold">Union requests</h2>
          {requests.length === 0 ? (
            <p className="mt-3 max-w-prose leading-relaxed text-mute">
              Nothing tracked yet. Room bookings, refunds, sponsorship agreements and grant applications can be tracked here, with a
              reminder before each one is due. See <Link href="/processes" className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">every union process</Link>.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {requests.map(({ request, tracking }) => {
                const date = attentionDate(tracking);
                return (
                  <li key={request.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4">
                    <div className="min-w-0">
                      <Link href={`/app/s/${society.id}/requests/${request.id}`} className="break-words text-lg font-semibold underline-offset-4 hover:underline">
                        {request.title}
                      </Link>
                      <p className="text-sm text-mute">
                        {request.process.title}
                        {date ? ` · ${tracking.state === "waiting" || tracking.state === "chase" ? "answer expected by" : "submit by"} ${formatLongDate(date)}` : ""}
                      </p>
                    </div>
                    <RequestStatePill state={tracking.state} />
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}

      {keyDates.length > 0 ? (
        <section className="mt-10">
          <h2 id="key-dates-heading" className="text-xl font-semibold">Union dates coming up</h2>
          <KeyDateList dates={keyDates} headingId="key-dates-heading" />
        </section>
      ) : null}

      {events.length === 0 ? (
        <p className="mt-10 max-w-prose leading-relaxed text-mute">
          No events yet.{editor ? " Plan one and its deadlines, risk assessment and budget are kept here for the whole committee." : ""}
        </p>
      ) : null}

      {years.map((year) => (
        <section key={year} aria-labelledby={`year-${year}`} className="mt-10">
          <h2 id={`year-${year}`} className="text-xl font-semibold">{year}</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {events.filter((e) => e.academicYear === year).map((e) => {
              const { facts } = e.content;
              const evaluation = evaluatePlan(e.content, e.checklist, today);
              const outstanding = evaluation?.requirements.filter((r) => isOutstanding(e.checklist, r.id)).length ?? 0;
              const past = facts.eventDate !== null && facts.eventDate < today;
              return (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4">
                  <div className="min-w-0">
                    <Link href={`/app/s/${society.id}/events/${e.id}`} className="break-words text-lg font-semibold underline-offset-4 hover:underline">
                      {facts.title}
                    </Link>
                    <p className="text-sm text-mute">
                      {facts.eventDate ? formatLongDate(facts.eventDate) : "Date to be confirmed"}
                      {past
                        ? " · held"
                        : outstanding > 0 && evaluation?.nextDueDate
                          ? ` · ${outstanding} to submit, next by ${formatLongDate(evaluation.nextDueDate)}`
                          : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {evaluation && !past ? <StatusPill status={evaluation.status} /> : null}
                    {editor ? (
                      <form action={cloneEventAction.bind(null, society.id, e.id)}>
                        <button type="submit" className="btn-quiet" aria-label={`Copy ${facts.title} to next year`}>Copy to next year</button>
                      </form>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
