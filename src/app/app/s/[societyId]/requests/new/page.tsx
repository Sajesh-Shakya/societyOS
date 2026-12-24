import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createRequestAction } from "@/app/app/request-actions";
import { RequestForm } from "@/components/processes/RequestForm";
import { IsoDateSchema } from "@/domain/processes/request";
import { getProcess, processesFor } from "@/domain/processes/registry";
import { requireSession } from "@/server/db/session";
import { canEdit, getSociety } from "@/server/store/workspace";

export default async function NewRequestPage({
  params,
  searchParams,
}: {
  params: Promise<{ societyId: string }>;
  searchParams: Promise<{ process?: string | string[]; neededBy?: string | string[] }>;
}) {
  const { societyId } = await params;
  const session = await requireSession(`/app/s/${societyId}/requests/new`);
  const society = await getSociety(session, societyId);
  if (!society) notFound();
  if (!canEdit(society.role)) redirect(`/app/s/${society.id}`);
  const processes = processesFor(society.universityId);
  if (processes.length === 0) redirect(`/app/s/${society.id}`);
  const { process: wanted, neededBy: wantedDate } = await searchParams;
  const neededBy = IsoDateSchema.safeParse(wantedDate).data ?? "";
  const preset = typeof wanted === "string" ? getProcess(wanted) : undefined;
  const processId = preset?.universityId === society.universityId ? preset.id : processes[0].id;

  return (
    <div className="mx-auto max-w-prose px-4 py-8 sm:px-6 sm:py-12">
      <p className="text-sm">
        <Link href={`/app/s/${society.id}`} className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">{society.name}</Link>
      </p>
      <h1 className="mt-6 font-display text-3xl font-medium tracking-tight">Track a union request</h1>
      <p className="mt-3 leading-relaxed text-mute">
        Society OS works out when it has to go in and reminds the committee. A committee member submits it in the union&apos;s own system.
      </p>
      <div className="mt-8">
        <RequestForm
          action={createRequestAction.bind(null, society.id)}
          processes={processes.map((p) => ({ id: p.id, title: p.title, area: p.area, variants: p.leadVariants?.map((v) => ({ id: v.id, label: v.label })) }))}
          values={{ processId, title: "", neededBy, variant: "", status: "preparing", submittedOn: "", reference: "", notes: "" }}
        />
      </div>
    </div>
  );
}
