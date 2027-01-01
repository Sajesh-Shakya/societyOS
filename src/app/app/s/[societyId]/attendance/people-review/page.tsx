import { redirect } from "next/navigation";
import { ConflictList } from "@/modules/attendance/components/identity/conflict-list";
import { PersonActions, RestoreButton } from "@/modules/attendance/components/identity/person-actions";
import { SameNameGroups } from "@/modules/attendance/components/identity/same-name-groups";
import { ClubNotLinkedError, requireAdmin, UnauthorizedError } from "@/modules/attendance/lib/auth/require-admin";
import { listArchivedPeople } from "@/modules/attendance/lib/identity/person-admin";
import {
  listIncompleteNames,
  listOpenConflicts,
  listRecentOverwrites,
  listSameNameGroups,
  loadClubPeople,
} from "@/modules/attendance/lib/identity/review-queries";

export const dynamic = "force-dynamic";

export default async function AttendancePeopleReviewPage({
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
    if (error instanceof UnauthorizedError) redirect(`/login?next=${encodeURIComponent(`/app/s/${societyId}/attendance/people-review`)}`);
    throw error;
  }

  const peoplePromise = loadClubPeople(clubId);
  const [archived, conflicts, overwrites, groups, incomplete] = await Promise.all([
    listArchivedPeople(clubId),
    listOpenConflicts(clubId),
    listRecentOverwrites(clubId, 30),
    peoplePromise.then((people) => listSameNameGroups(clubId, people)),
    peoplePromise.then((people) => listIncompleteNames(clubId, people)),
  ]);

  return (
    <div className="max-w-task space-y-8">
      <p className="text-sm text-mute">
        CID conflicts that need a decision, people who may be duplicates, and names that look incomplete.
      </p>

      <section>
        <h2 className="section-title">Open CID conflicts ({conflicts.length})</h2>
        <div className="mt-3">
          <ConflictList clubSlug={societyId} conflicts={conflicts} />
        </div>
      </section>

      <section>
        <details className="rounded-sheet border border-line bg-card p-4">
          <summary className="cursor-pointer font-semibold">Recent changes ({overwrites.length})</summary>
          {overwrites.length === 0 ? (
            <p className="mt-3 text-sm text-mute">No CIDs have been overwritten.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {overwrites.map((o) => (
                <li key={o.id} className="text-sm" data-testid="recent-change">
                  <span className="font-medium">{o.personName}</span>
                  {": CID "}
                  {o.previousCid ?? "none"}
                  {o.previousSource ? ` (${o.previousSource})` : ""}
                  {o.otherPersonName ? (
                    <> taken by {o.otherPersonName} ({o.newSource} evidence)</>
                  ) : (
                    <>
                      {" → "}
                      {o.newCid} ({o.newSource})
                    </>
                  )}
                  <span className="text-xs text-mute">
                    {" · "}
                    {new Date(o.createdAt).toLocaleString()}
                    {o.by ? ` · by ${o.by}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </details>
      </section>

      <section className="section">
        <h2 className="section-title">Same-name groups ({groups.length})</h2>
        <p className="mt-1 text-sm text-mute">
          People with the same full name. Pick which record to keep and merge the rest into it, or mark them as different.
        </p>
        <div className="mt-3">
          <SameNameGroups clubSlug={societyId} groups={groups} />
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">Names that look incomplete ({incomplete.length})</h2>
        <p className="mt-1 text-sm text-mute">People whose full name is a single word.</p>
        {incomplete.length === 0 ? (
          <p className="mt-3 text-sm text-mute">None.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {incomplete.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm" data-testid="incomplete-name">
                <span>
                  <span className="font-medium">{p.fullName}</span>
                  <span className="text-xs text-mute">
                    {" · "}
                    {p.email ?? "No email"}
                    {" · CID "}
                    {p.cid ?? "none"}
                  </span>
                </span>
                <PersonActions clubSlug={societyId} personId={p.id} fullName={p.fullName} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <details className="rounded-sheet border border-line bg-card p-4">
          <summary className="cursor-pointer font-semibold">Archived people ({archived.length})</summary>
          {archived.length === 0 ? (
            <p className="mt-3 text-sm text-mute">Nobody is archived.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {archived.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm" data-testid="archived-person">
                  <span>
                    <span className="font-medium">{p.fullName}</span>
                    <span className="text-xs text-mute">
                      {" · "}
                      {p.email ?? "No email"}
                    </span>
                  </span>
                  <RestoreButton clubSlug={societyId} personId={p.id} />
                </li>
              ))}
            </ul>
          )}
        </details>
      </section>
    </div>
  );
}
