import { notFound } from "next/navigation";
import { AttendanceShell } from "@/modules/attendance/components/nav/AttendanceShell";
import { countFailedChaseEmails } from "@/modules/attendance/lib/chase/queries";
import { countOpenConflicts } from "@/modules/attendance/lib/identity/review-queries";
import { requireSession } from "@/server/db/session";
import { getSociety } from "@/server/store/workspace";

export const dynamic = "force-dynamic";

export default async function AttendanceLayout({
  params,
  children,
}: {
  params: Promise<{ societyId: string }>;
  children: React.ReactNode;
}) {
  const { societyId } = await params;
  const session = await requireSession(`/app/s/${societyId}/attendance`);
  const society = await getSociety(session, societyId);
  if (!society) notFound();

  let failedChaseCount = 0;
  let openConflictCount = 0;
  if (society.attendanceClubId) {
    try {
      [failedChaseCount, openConflictCount] = await Promise.all([
        countFailedChaseEmails(society.attendanceClubId),
        countOpenConflicts(society.attendanceClubId),
      ]);
    } catch {
      // Non-fatal if attendance tables aren't present yet in a local environment.
    }
  }

  return (
    <AttendanceShell
      societyId={society.id}
      societyName={society.name}
      universityId={society.universityId}
      failedChaseCount={failedChaseCount}
      openConflictCount={openConflictCount}
    >
      {children}
    </AttendanceShell>
  );
}
