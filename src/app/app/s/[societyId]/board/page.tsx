import Link from "next/link";
import { notFound } from "next/navigation";
import { SocietyBoard } from "@/components/board/SocietyBoard";
import { requireSession } from "@/server/db/session";
import { todayIso } from "@/server/env";
import { getBoard } from "@/server/store/board";
import { canEdit, getSociety, listEvents, listMembers } from "@/server/store/workspace";

export default async function SocietyBoardPage({ params }: { params: Promise<{ societyId: string }> }) {
  const { societyId } = await params;
  const session = await requireSession(`/app/s/${societyId}/board`);
  const society = await getSociety(session, societyId);
  if (!society) notFound();

  const [board, members, events] = await Promise.all([
    getBoard(session, society.id, society.role),
    listMembers(session, society.id),
    listEvents(session, society.id),
  ]);

  return (
    <div data-union={society.universityId} className="page py-8 sm:py-12">
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link href={`/app/s/${society.id}`} className="link">
          {society.name}
        </Link>
      </nav>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="page-title">Committee board</h1>
          <p className="mt-1 text-sm text-mute">
            Track committee tasks across columns, assign admins or committee members, and link cards to event plans.
          </p>
        </div>
        <Link href={`/app/s/${society.id}/members`} className="btn-quiet">
          Manage admins &amp; members
        </Link>
      </div>

      <SocietyBoard
        societyId={society.id}
        initialColumns={board.columns}
        initialCards={board.cards}
        members={members}
        events={events.map((e) => ({
          id: e.id,
          title: e.content.facts.title,
          eventDate: e.content.facts.eventDate,
        }))}
        canEdit={canEdit(society.role)}
        todayIso={todayIso()}
      />
    </div>
  );
}
