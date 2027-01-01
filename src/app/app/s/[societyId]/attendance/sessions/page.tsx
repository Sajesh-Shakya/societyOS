import { redirect } from "next/navigation";
import { PendingLink } from "@/modules/attendance/components/nav/pending-link";
import { Badge } from "@/modules/attendance/components/ui/badge";
import { Button } from "@/modules/attendance/components/ui/button";
import { isInPrefetchWindow } from "@/modules/attendance/lib/attendance/event-window";
import { splitSessionsForDisplay } from "@/modules/attendance/lib/attendance/list-display";
import { listRecentSessions } from "@/modules/attendance/lib/attendance/queries";
import { ClubNotLinkedError, requireAdmin, UnauthorizedError } from "@/modules/attendance/lib/auth/require-admin";
import { clubPath } from "@/modules/attendance/lib/club-path";

export const dynamic = "force-dynamic";

export default async function AttendanceSessionsPage({
  params,
}: {
  params: Promise<{ societyId: string }>;
}) {
  const { societyId } = await params;
  let clubId: string;
  try {
    ({ clubId } = await requireAdmin(societyId));
  } catch (error) {
    if (error instanceof ClubNotLinkedError) redirect(`/app/s/${societyId}/attendance`);
    if (error instanceof UnauthorizedError) redirect(`/login?next=${encodeURIComponent(`/app/s/${societyId}/attendance/sessions`)}`);
    throw error;
  }

  const sessions = await listRecentSessions(clubId);
  const todaySessions = sessions.filter((s) => s.isToday);
  const upcomingSessions = sessions.filter((s) => !s.isToday && s.isFuture).reverse();
  const pastSessions = sessions.filter((s) => !s.isToday && !s.isFuture);
  const upcoming = splitSessionsForDisplay(upcomingSessions, 3);
  const past = splitSessionsForDisplay(pastSessions, 3);

  return (
    <div className="max-w-task">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-mute">Pick a session to take attendance, or create a new one.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <PendingLink href={clubPath(societyId, "/sessions/new")}>New session (eActivities)</PendingLink>
          </Button>
          <Button asChild variant="outline" size="sm">
            <PendingLink href={clubPath(societyId, "/sessions/import")}>New session (CSV)</PendingLink>
          </Button>
          <Button asChild variant="outline" size="sm">
            <PendingLink href={clubPath(societyId, "/sessions/recurring")}>New recurring series</PendingLink>
          </Button>
        </div>
      </div>

      {todaySessions.length > 0 ? (
        <section className="mt-8">
          <h2 className="eyebrow uppercase tracking-wide">Today</h2>
          <div className="mt-2 flex flex-col gap-2">
            {todaySessions.map((s) => (
              <SessionRow key={s.id} session={s} societyId={societyId} />
            ))}
          </div>
        </section>
      ) : null}

      {upcomingSessions.length > 0 ? (
        <section className="mt-8">
          <h2 className="eyebrow uppercase tracking-wide">Upcoming</h2>
          <div className="mt-2 flex flex-col gap-2">
            {upcoming.shown.map((s) => (
              <SessionRow key={s.id} session={s} societyId={societyId} />
            ))}
            {upcoming.folded.length > 0 ? (
              <details data-testid="upcoming-more">
                <summary className="cursor-pointer px-1 text-xs text-mute">
                  Show {upcoming.folded.length} more upcoming
                </summary>
                <div className="mt-2 flex flex-col gap-2">
                  {upcoming.folded.map((s) => (
                    <SessionRow key={s.id} session={s} societyId={societyId} />
                  ))}
                </div>
              </details>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="mt-8">
        <h2 className="eyebrow uppercase tracking-wide">Past (last 30 days)</h2>
        <div className="mt-2 flex flex-col gap-2">
          {pastSessions.length > 0 ? (
            <>
              {past.shown.map((s) => (
                <SessionRow key={s.id} session={s} societyId={societyId} />
              ))}
              {past.folded.length > 0 ? (
                <details data-testid="past-more">
                  <summary className="cursor-pointer px-1 text-xs text-mute">
                    Show {past.folded.length} earlier
                  </summary>
                  <div className="mt-2 flex flex-col gap-2">
                    {past.folded.map((s) => (
                      <SessionRow key={s.id} session={s} societyId={societyId} />
                    ))}
                  </div>
                </details>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-mute">No sessions in the last 30 days.</p>
          )}
        </div>
      </section>

      {sessions.length === 0 ? (
        <p className="mt-8 text-sm text-mute">No sessions yet — create one to get started.</p>
      ) : null}
    </div>
  );
}

function SessionRow({
  session,
  societyId,
}: {
  session: {
    id: string;
    title: string;
    startsAt: string;
    endsAt: string | null;
    attendeeCount: number;
    cancelledAt: string | null;
  };
  societyId: string;
}) {
  const inWindow = isInPrefetchWindow({
    startsAt: new Date(session.startsAt),
    endsAt: session.endsAt ? new Date(session.endsAt) : null,
    cancelledAt: session.cancelledAt ? new Date(session.cancelledAt) : null,
    now: new Date(),
  });
  return (
    <PendingLink
      href={clubPath(societyId, `/sessions/${session.id}`)}
      prefetch={inWindow ? true : null}
      spinnerClassName="absolute right-2 top-2 text-mute"
      className="relative flex flex-col gap-2 rounded-sheet border border-line bg-card p-4 transition-colors hover:border-faint sm:flex-row sm:items-center sm:justify-between sm:gap-4"
    >
      <div>
        <p className={`font-medium ${session.cancelledAt ? "text-mute line-through" : "text-ink"}`}>
          {session.title}
        </p>
        <p className="num text-xs text-mute">{new Date(session.startsAt).toLocaleString()}</p>
      </div>
      <div className="flex items-center gap-2 self-start sm:self-auto">
        {session.cancelledAt ? <Badge variant="destructive">Cancelled</Badge> : null}
        <Badge variant="secondary">
          {session.attendeeCount} attendee{session.attendeeCount === 1 ? "" : "s"}
        </Badge>
      </div>
    </PendingLink>
  );
}
