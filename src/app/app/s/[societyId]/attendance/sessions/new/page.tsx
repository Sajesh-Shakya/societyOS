import Link from "next/link";
import { redirect } from "next/navigation";
import { SessionPicker } from "@/modules/attendance/components/attendance/session-picker";
import { ClubNotLinkedError, requireAdmin, UnauthorizedError } from "@/modules/attendance/lib/auth/require-admin";
import { clubPath } from "@/modules/attendance/lib/club-path";
import { getEactivitiesCredentials } from "@/modules/attendance/lib/eactivities/credentials";
import { EactivitiesProvider } from "@/modules/attendance/lib/eactivities/provider";
import { EactivitiesNotConfiguredError } from "@/modules/attendance/lib/eactivities/types";

export const dynamic = "force-dynamic";

export default async function NewAttendanceSessionPage({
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
    if (error instanceof UnauthorizedError) redirect(`/login?next=${encodeURIComponent(`/app/s/${societyId}/attendance/sessions/new`)}`);
    throw error;
  }

  let events: Awaited<ReturnType<EactivitiesProvider["getEvents"]>>;
  try {
    const provider = new EactivitiesProvider(await getEactivitiesCredentials(clubId));
    events = await provider.getEvents();
  } catch (error) {
    if (error instanceof EactivitiesNotConfiguredError) {
      return (
        <div className="max-w-task">
          <Link href={clubPath(societyId, "/sessions")} className="link text-sm">
            ← All sessions
          </Link>
          <h2 className="mt-4 section-title">New session (eActivities)</h2>
          <p className="mt-2 text-sm text-mute">
            eActivities isn&apos;t configured for this club yet — use CSV import instead.
          </p>
        </div>
      );
    }
    throw error;
  }

  return (
    <div className="max-w-task">
      <Link href={clubPath(societyId, "/sessions")} className="link text-sm">
        ← All sessions
      </Link>
      <h2 className="mt-4 section-title">New session (eActivities)</h2>
      <p className="mt-1 text-sm text-mute">
        Pick the What&apos;s On event, then which of its signups is the attendance roster.
      </p>
      <div className="sheet mt-6">
        <SessionPicker
          events={events.map((e) => ({
            id: e.ID,
            title: e.Title,
            startsAt: e.EventStart,
          }))}
          clubSlug={societyId}
        />
      </div>
    </div>
  );
}
