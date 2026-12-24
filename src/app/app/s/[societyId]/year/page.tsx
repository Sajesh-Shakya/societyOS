import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyButton } from "@/components/plan/CopyButton";
import { YearPlanView } from "@/components/processes/YearPlanView";
import { handoverMarkdown } from "@/domain/exports/handover";
import { trackRequest } from "@/domain/processes/request";
import { yearAttention, yearPlan } from "@/domain/processes/year";
import { getRulebook } from "@/domain/rules/registry";
import { requireSession } from "@/server/db/session";
import { todayIso } from "@/server/env";
import { listRequests } from "@/server/store/requests";
import { canEdit, getSociety, listEvents } from "@/server/store/workspace";

export default async function SocietyYearPage({ params }: { params: Promise<{ societyId: string }> }) {
  const { societyId } = await params;
  const session = await requireSession(`/app/s/${societyId}/year`);
  const society = await getSociety(session, societyId);
  if (!society) notFound();
  const today = todayIso();
  const calendar = getRulebook(society.universityId)?.calendar;
  const [requests, events] = await Promise.all([listRequests(session, society.id), listEvents(session, society.id)]);
  const plan = yearPlan(
    society.universityId,
    today,
    requests.map((r) => ({ id: r.id, processId: r.process.id, status: r.status, on: r.neededBy ?? r.submittedOn ?? r.createdOn })),
  );
  const attention = yearAttention(plan);
  const handover = handoverMarkdown({
    societyName: society.name,
    todayIso: today,
    plan,
    openRequests: requests
      .filter((r) => !["approved", "rejected", "closed"].includes(r.status))
      .map((r) => ({ title: r.title, processTitle: r.process.title, reference: r.reference, tracking: trackRequest(r.process, r, today, calendar) })),
    events: events
      .filter((e) => e.academicYear === plan.year.label)
      .map((e) => ({ title: e.content.facts.title, date: e.content.facts.eventDate || null }))
      .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999")),
  });

  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6 sm:py-12">
      <p className="text-sm">
        <Link href={`/app/s/${society.id}`} className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">{society.name}</Link>
      </p>
      <h1 className="mt-6 font-serif text-3xl font-medium tracking-tight sm:text-4xl">The committee year {plan.year.label}</h1>
      <p className="mt-4 max-w-prose leading-relaxed text-mute">
        {plan.datesMissing
          ? "Nothing to show against the Union's dates yet."
          : attention.length === 0
            ? "Nothing needs attention right now."
            : `${attention.length} ${attention.length === 1 ? "date needs" : "dates need"} attention: missed, or coming up in the next two weeks with nothing tracked.`}
      </p>
      <YearPlanView plan={plan} societyId={society.id} canTrack={canEdit(society.role)} />

      <section aria-labelledby="handover-heading" className="mt-10">
        <h2 id="handover-heading" className="font-serif text-2xl font-medium">Handover document</h2>
        <p className="mt-2 max-w-prose leading-relaxed text-mute">
          Written from what is saved here: open requests, this year&apos;s dates and events. It holds no logins, bank details or
          personal details. Pass those on in person.
        </p>
        <label htmlFor="handover-text" className="sr-only">Handover document as text</label>
        <textarea id="handover-text" readOnly rows={16} value={handover} className="mt-3 block w-full rounded-[3px] border border-line bg-wash p-3 font-mono text-sm" />
        <div className="mt-3"><CopyButton text={handover} label="Copy the handover document" /></div>
      </section>
    </div>
  );
}
