import Link from "next/link";
import { redirect } from "next/navigation";
import { RecurringSessionForm } from "@/modules/attendance/components/attendance/recurring-session-form";
import { ClubNotLinkedError, requireAdmin, UnauthorizedError } from "@/modules/attendance/lib/auth/require-admin";
import { clubPath } from "@/modules/attendance/lib/club-path";

export const dynamic = "force-dynamic";

export default async function RecurringAttendanceSessionPage({
  params,
}: {
  params: Promise<{ societyId: string }>;
}) {
  const { societyId } = await params;
  try {
    await requireAdmin(societyId);
  } catch (error) {
    if (error instanceof ClubNotLinkedError) redirect(`/app/s/${societyId}/attendance`);
    if (error instanceof UnauthorizedError) redirect(`/login?next=${encodeURIComponent(`/app/s/${societyId}/attendance/sessions/recurring`)}`);
    throw error;
  }

  return (
    <div className="max-w-task">
      <Link href={clubPath(societyId, "/sessions")} className="link text-sm">
        ← All sessions
      </Link>
      <h2 className="mt-4 section-title">New recurring series</h2>
      <p className="mt-1 text-sm text-mute">
        Create a session every week from the first date until the repeat-until date.
      </p>
      <div className="sheet mt-6">
        <RecurringSessionForm clubSlug={societyId} />
      </div>
    </div>
  );
}
