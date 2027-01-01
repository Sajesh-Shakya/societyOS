import { notFound, redirect } from "next/navigation";
import { AttendanceScreen } from "@/modules/attendance/components/attendance/attendance-screen";
import { getSessionWithAttendance } from "@/modules/attendance/lib/attendance/queries";
import { ClubNotLinkedError, requireAdmin, UnauthorizedError } from "@/modules/attendance/lib/auth/require-admin";

export const dynamic = "force-dynamic";

export default async function SessionAttendancePage({
  params,
}: {
  params: Promise<{ societyId: string; sessionId: string }>;
}) {
  const { societyId, sessionId } = await params;
  let clubId: string;
  try {
    ({ clubId } = await requireAdmin(societyId));
  } catch (error) {
    if (error instanceof ClubNotLinkedError) redirect(`/app/s/${societyId}/attendance`);
    if (error instanceof UnauthorizedError) redirect(`/login?next=${encodeURIComponent(`/app/s/${societyId}/attendance/sessions/${sessionId}`)}`);
    throw error;
  }

  const session = await getSessionWithAttendance(sessionId, clubId);
  if (!session) notFound();

  return (
    <div className="max-w-task">
      <AttendanceScreen session={session} clubSlug={societyId} />
    </div>
  );
}
