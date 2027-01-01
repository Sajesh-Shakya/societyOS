import Link from "next/link";
import { redirect } from "next/navigation";
import { CsvImporter } from "@/modules/attendance/components/attendance/csv-importer";
import { ClubNotLinkedError, requireAdmin, UnauthorizedError } from "@/modules/attendance/lib/auth/require-admin";
import { clubPath } from "@/modules/attendance/lib/club-path";

export const dynamic = "force-dynamic";

export default async function ImportAttendanceSessionPage({
  params,
}: {
  params: Promise<{ societyId: string }>;
}) {
  const { societyId } = await params;
  try {
    await requireAdmin(societyId);
  } catch (error) {
    if (error instanceof ClubNotLinkedError) redirect(`/app/s/${societyId}/attendance`);
    if (error instanceof UnauthorizedError) redirect(`/login?next=${encodeURIComponent(`/app/s/${societyId}/attendance/sessions/import`)}`);
    throw error;
  }

  return (
    <div className="max-w-task">
      <Link href={clubPath(societyId, "/sessions")} className="link text-sm">
        ← All sessions
      </Link>
      <h2 className="mt-4 section-title">New session (CSV import)</h2>
      <p className="mt-1 text-sm text-mute">
        Upload the attendee roster exported from eActivities&apos; dashboard when the API is unavailable.
      </p>
      <div className="sheet mt-6">
        <CsvImporter clubSlug={societyId} />
      </div>
    </div>
  );
}
