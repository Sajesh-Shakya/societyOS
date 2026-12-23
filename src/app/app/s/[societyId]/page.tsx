import Link from "next/link";
import { notFound } from "next/navigation";
import { cloneEventAction } from "@/app/app/actions";
import { StatusPill } from "@/components/ui/badges";
import { evaluatePlan, isOutstanding } from "@/domain/plan-eval";
import { formatLongDate } from "@/domain/rules/presets";
import { getRulebook } from "@/domain/rules/registry";
import { requireSession } from "@/server/db/session";
import { todayIso } from "@/server/env";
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

  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6 sm:py-12">
      <p className="eyebrow">
        {rulebook?.name}
        {body && rulebook && rulebook.bodies.length > 1 ? ` · ${body.name}` : ""}
      </p>
      <h1 className="mt-3 break-words font-serif text-3xl font-medium tracking-tight sm:text-4xl">{society.name}</h1>
      <div className="mt-5 flex flex-wrap gap-3">
        {editor ? <Link href={`/app/s/${society.id}/new`} className="btn-primary">Plan an event</Link> : null}
        <Link href={`/app/s/${society.id}/members`} className="btn-secondary">Members</Link>
      </div>

      {events.length === 0 ? (
        <p className="mt-10 max-w-prose leading-relaxed text-mute">
          No events yet.{editor ? " Plan one and its deadlines, risk assessment and budget are kept here for the whole committee." : ""}
        </p>
      ) : null}

      {years.map((year) => (
        <section key={year} aria-labelledby={`year-${year}`} className="mt-10">
          <h2 id={`year-${year}`} className="font-serif text-2xl font-medium">{year}</h2>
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
