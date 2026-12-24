import Link from "next/link";
import { notFound } from "next/navigation";
import { saveAnswersAction } from "@/app/app/request-actions";
import { PackBuilder } from "@/components/forms/PackBuilder";
import { NO_CLOSURES } from "@/domain/calendar/working-days";
import { formsForProcess } from "@/domain/forms/registry";
import { getRulebook } from "@/domain/rules/registry";
import { requireSession } from "@/server/db/session";
import { todayIso } from "@/server/env";
import { getRequest } from "@/server/store/requests";
import { canEdit, getSociety } from "@/server/store/workspace";

export default async function RequestPackPage({
  params,
  searchParams,
}: {
  params: Promise<{ societyId: string; requestId: string }>;
  searchParams: Promise<{ form?: string | string[] }>;
}) {
  const { societyId, requestId } = await params;
  const session = await requireSession(`/app/s/${societyId}/requests/${requestId}/pack`);
  const society = await getSociety(session, societyId);
  if (!society) notFound();
  const request = await getRequest(session, society.id, requestId);
  if (!request) notFound();
  const forms = formsForProcess(request.processId);
  if (forms.length === 0) notFound();
  const wanted = (await searchParams).form;
  // The form asked for, else the one already started, else the first this process uses.
  const form = forms.find((f) => f.id === wanted) ?? request.form ?? forms[0];
  const started = request.form?.id === form.id;
  const editor = canEdit(society.role);
  const back = `/app/s/${society.id}/requests/${request.id}`;
  const link = "text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent";

  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6 sm:py-12">
      <p className="text-sm"><Link href={back} className={link}>{request.title}</Link></p>
      <p className="eyebrow mt-6">Committee Admin Form</p>
      <h1 className="mt-3 break-words font-serif text-3xl font-medium tracking-tight sm:text-4xl">{form.title}</h1>
      <p className="mt-4 max-w-prose leading-relaxed text-mute">
        Prepare the answers with your committee, then one of you copies them into the union&apos;s form and submits it.
        Files and personal details are never kept here.
      </p>
      {forms.length > 1 ? (
        <nav aria-label="Forms for this request" className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {forms.map((f) => f.id === form.id
            ? <span key={f.id} aria-current="page" className="font-semibold">{f.title}</span>
            : <Link key={f.id} href={`${back}/pack?form=${encodeURIComponent(f.id)}`} className={link}>{f.title}</Link>)}
        </nav>
      ) : null}
      {request.form && !started ? (
        <p className="mt-4 max-w-prose rounded-[3px] border border-warn/40 bg-warn-soft px-3 py-2 text-sm">
          This request already has answers for {request.form.title}. Saving here replaces them.
        </p>
      ) : null}
      {editor ? null : <p className="mt-4 text-sm text-mute">You have view access, so you cannot change these answers.</p>}
      <div className="mt-8">
        <PackBuilder
          key={form.id}
          form={form}
          initial={started ? request.answers : {}}
          today={todayIso()}
          calendar={getRulebook(society.universityId)?.calendar ?? NO_CLOSURES}
          save={editor ? saveAnswersAction.bind(null, society.id, request.id, form.id) : undefined}
          readOnly={!editor}
        />
      </div>
    </div>
  );
}
