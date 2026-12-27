import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteRequestAction, updateRequestAction } from "@/app/app/request-actions";
import { ProcessGuide, RequestStatePill } from "@/components/processes/ProcessParts";
import { RequestForm } from "@/components/processes/RequestForm";
import { moneyNote } from "@/domain/finance/imperial";
import { checkAnswers } from "@/domain/forms/check";
import { formsForProcess } from "@/domain/forms/registry";
import { trackRequest } from "@/domain/processes/request";
import { formatLongDate } from "@/domain/rules/presets";
import { getRulebook } from "@/domain/rules/registry";
import { requireSession } from "@/server/db/session";
import { todayIso } from "@/server/env";
import { getRequest } from "@/server/store/requests";
import { canEdit, getEvent, getSociety } from "@/server/store/workspace";

export default async function RequestPage({ params }: { params: Promise<{ societyId: string; requestId: string }> }) {
  const { societyId, requestId } = await params;
  const session = await requireSession(`/app/s/${societyId}/requests/${requestId}`);
  const society = await getSociety(session, societyId);
  if (!society) notFound();
  const request = await getRequest(session, society.id, requestId);
  if (!request) notFound();
  const { process } = request;
  const tracking = trackRequest(process, request, todayIso(), getRulebook(society.universityId)?.calendar);
  const editor = canEdit(society.role);
  const event = request.eventId ? await getEvent(session, society.id, request.eventId) : null;
  const forms = formsForProcess(process.id);
  const calendar = getRulebook(society.universityId)?.calendar;
  const money = moneyNote(process.id, request, todayIso(), calendar);
  const pack = request.form ? checkAnswers(request.form, request.answers, { today: todayIso(), calendar }) : null;

  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6 sm:py-12">
      <p className="text-sm">
        <Link href={`/app/s/${society.id}`} className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">{society.name}</Link>
      </p>
      <p className="eyebrow mt-6">{process.title}</p>
      {event ? (
        <p className="mt-2 text-sm">
          For the event{" "}
          <Link href={`/app/s/${society.id}/events/${event.id}`} className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">{event.content.facts.title}</Link>
        </p>
      ) : null}
      <h1 className="mt-3 break-words font-display text-3xl font-medium tracking-tight sm:text-4xl">{request.title}</h1>

      <section aria-labelledby="standing-heading" className="card mt-6 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="standing-heading" className="font-display text-xl font-medium">Where it stands</h2>
          <RequestStatePill state={tracking.state} />
        </div>
        <p className="mt-3 leading-relaxed">{tracking.next}</p>
        <dl className="mt-3 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-3">
          {request.neededBy ? <div><dt className="text-mute">Needed for</dt><dd className="font-medium">{formatLongDate(request.neededBy)}</dd></div> : null}
          {tracking.submitBy ? <div><dt className="text-mute">Submit by</dt><dd className="font-medium">{formatLongDate(tracking.submitBy)}</dd></div> : null}
          {tracking.respondBy ? <div><dt className="text-mute">Answer expected by</dt><dd className="font-medium">{formatLongDate(tracking.respondBy)}</dd></div> : null}
        </dl>
      </section>

      {money ? (
        <section aria-labelledby="money-heading" className="card mt-6 p-4 sm:p-5">
          <h2 id="money-heading" className="font-display text-xl font-medium">{money.heading}</h2>
          <p className="mt-2 max-w-prose leading-relaxed">{money.text.replace(/\d{4}-\d{2}-\d{2}/g, (d) => formatLongDate(d))}</p>
          <p className="mt-2 text-sm">
            <Link href="/money" className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">Open the money helper</Link>
          </p>
        </section>
      ) : null}

      {forms.length > 0 ? (
        <section aria-labelledby="pack-heading" className="card mt-6 p-4 sm:p-5">
          <h2 id="pack-heading" className="font-display text-xl font-medium">The union&apos;s form</h2>
          <p className="mt-2 leading-relaxed">
            {request.form && pack
              ? pack.ready
                ? `${request.form.title}: the answers are ready for a committee member to review and submit.`
                : `${request.form.title}: ${pack.missing.length} required ${pack.missing.length === 1 ? "answer" : "answers"} missing${pack.problems.length ? `, ${pack.problems.length} to fix` : ""}.`
              : "Prepare the answers here first, then copy them into the union's form."}
          </p>
          <ul className="mt-3 flex flex-wrap gap-3">
            {forms.map((f) => (
              <li key={f.id}>
                <Link href={`/app/s/${society.id}/requests/${request.id}/pack?form=${encodeURIComponent(f.id)}`} className="btn-secondary">
                  {request.form?.id === f.id ? `Continue: ${f.title}` : `Prepare: ${f.title}`}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mt-8 grid gap-10 lg:grid-cols-2">
        <section aria-labelledby="details-heading">
          <h2 id="details-heading" className="font-display text-2xl font-medium">Details</h2>
          <div className="mt-4">
            <RequestForm
              key={`${request.status}-${request.submittedOn ?? ""}-${request.variant}`}
              action={updateRequestAction.bind(null, society.id, request.id)}
              readOnly={!editor}
              variants={process.leadVariants?.map((v) => ({ id: v.id, label: v.label }))}
              values={{
                processId: request.processId,
                title: request.title,
                neededBy: request.neededBy ?? "",
                variant: request.variant,
                status: request.status,
                submittedOn: request.submittedOn ?? "",
                reference: request.reference,
                notes: request.notes,
              }}
            />
          </div>
          {editor ? (
            <form action={deleteRequestAction.bind(null, society.id, request.id)} className="mt-6 border-t border-line pt-4">
              <button type="submit" className="btn-quiet">Delete this request</button>
            </form>
          ) : (
            <p className="mt-4 text-sm text-mute">You have view access, so you cannot change this request.</p>
          )}
        </section>
        <div>
          <ProcessGuide process={process} />
        </div>
      </div>
    </div>
  );
}
