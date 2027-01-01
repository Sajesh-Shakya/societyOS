import { notFound, redirect } from "next/navigation";
import { AttendanceSetup } from "@/modules/attendance/components/AttendanceSetup";
import { listAttendanceClubs } from "@/modules/attendance/lib/auth/require-admin";
import { clubPath } from "@/modules/attendance/lib/club-path";
import { requireSession } from "@/server/db/session";
import { getSociety } from "@/server/store/workspace";

export const dynamic = "force-dynamic";

export default async function AttendanceIndexPage({
  params,
}: {
  params: Promise<{ societyId: string }>;
}) {
  const { societyId } = await params;
  const session = await requireSession(`/app/s/${societyId}/attendance`);
  const society = await getSociety(session, societyId);
  if (!society) notFound();

  if (society.attendanceClubId) {
    redirect(clubPath(society.id, "/sessions"));
  }

  const existingClubs = society.role === "owner" ? await listAttendanceClubs(session.user.email) : [];
  return (
    <AttendanceSetup
      societyId={society.id}
      societyName={society.name}
      isOwner={society.role === "owner"}
      existingClubs={existingClubs}
    />
  );
}
