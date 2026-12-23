import { notFound, redirect } from "next/navigation";
import { createEventAction } from "@/app/app/actions";
import { Sandbox } from "@/components/sandbox/Sandbox";
import { requireSession } from "@/server/db/session";
import { todayIso } from "@/server/env";
import { canEdit, getSociety } from "@/server/store/workspace";

export default async function NewEventPage({ params }: { params: Promise<{ societyId: string }> }) {
  const { societyId } = await params;
  const session = await requireSession(`/app/s/${societyId}/new`);
  const society = await getSociety(session, societyId);
  if (!society) notFound();
  if (!canEdit(society.role)) redirect(`/app/s/${society.id}`);
  return (
    <Sandbox
      today={todayIso()}
      society={{ name: society.name, universityId: society.universityId, bodyId: society.bodyId }}
      saveEvent={createEventAction.bind(null, society.id)}
    />
  );
}
