import { redirect } from "next/navigation";
import { Badge } from "@/modules/attendance/components/ui/badge";
import { ClubNotLinkedError, requireAdmin, UnauthorizedError } from "@/modules/attendance/lib/auth/require-admin";
import { listActiveDebtCycles } from "@/modules/attendance/lib/chase/debt-cycles";

export const dynamic = "force-dynamic";

function daysAgo(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24));
}

export default async function AttendanceUnpaidPage({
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
    if (error instanceof UnauthorizedError) redirect(`/login?next=${encodeURIComponent(`/app/s/${societyId}/attendance/unpaid`)}`);
    throw error;
  }

  const cycles = (await listActiveDebtCycles(clubId)).sort((a, b) => {
    if (b.debtCount !== a.debtCount) return b.debtCount - a.debtCount;
    return new Date(a.debtCycleStartedAt).getTime() - new Date(b.debtCycleStartedAt).getTime();
  });

  return (
    <div className="max-w-task">
      <p className="text-sm text-mute">
        Everyone currently in debt, worst first. Excludes exempt members and each person&apos;s free trial session.
      </p>

      {cycles.length === 0 ? (
        <p className="mt-6 text-sm text-mute">Nobody currently owes anything.</p>
      ) : (
        <div className="mt-6 flex flex-col gap-2">
          {cycles.map((cycle) => (
            <div
              key={cycle.personId}
              className="flex flex-col gap-3 rounded-sheet border border-line bg-card p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
            >
              <div>
                <p className="font-medium text-ink">{cycle.fullName}</p>
                <p className="text-xs text-mute">{cycle.email}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="num text-xs text-mute">
                  owing since {new Date(cycle.debtCycleStartedAt).toLocaleDateString()} ({daysAgo(cycle.debtCycleStartedAt)}d ago)
                </span>
                <Badge variant={cycle.debtCount >= 3 ? "destructive" : "secondary"}>
                  {cycle.debtCount} unpaid {cycle.debtCount === 1 ? "session" : "sessions"}
                </Badge>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
