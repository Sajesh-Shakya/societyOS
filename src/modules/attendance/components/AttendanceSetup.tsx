"use client";

import { useActionState } from "react";
import {
  createClubForSocietyAction,
  linkExistingClubAction,
  type AttendanceLinkState,
} from "@/app/app/attendance-actions";
import type { ClubOption } from "@/modules/attendance/lib/auth/require-admin";

export function AttendanceSetup({
  societyId,
  societyName,
  isOwner,
  existingClubs,
}: {
  societyId: string;
  societyName: string;
  isOwner: boolean;
  existingClubs: ClubOption[];
}) {
  const [linkState, linkSubmit, linking] = useActionState<AttendanceLinkState, FormData>(
    linkExistingClubAction.bind(null, societyId),
    {},
  );
  const [createState, createSubmit, creating] = useActionState<AttendanceLinkState, FormData>(
    createClubForSocietyAction.bind(null, societyId),
    {},
  );

  if (!isOwner) {
    return (
      <div className="sheet mt-6 max-w-prose">
        <h2 className="section-title">Attendance is not connected yet</h2>
        <p className="mt-2 text-sm text-mute">
          Ask one of this society&apos;s Admins to link an existing attendance club or create a new one.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      {existingClubs.length > 0 ? (
        <section className="sheet">
          <h2 className="section-title">Link an existing attendance club</h2>
          <p className="mt-1 text-sm text-mute">
            Connect this society profile to an existing club in your Supabase project (all sessions, people, purchases and chase history stay intact).
          </p>
          <form action={linkSubmit} className="mt-4 space-y-4">
            <div>
              <label htmlFor="existing-club" className="label">Club</label>
              <select id="existing-club" name="clubId" className="field" required defaultValue={existingClubs[0]?.id}>
                {existingClubs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.slug})
                  </option>
                ))}
              </select>
            </div>
            {linkState.error ? <p role="alert" className="field-error">{linkState.error}</p> : null}
            <button type="submit" className="btn-primary" disabled={linking}>
              {linking ? "Linking…" : "Link club"}
            </button>
          </form>
        </section>
      ) : null}

      <section className="sheet">
        <h2 className="section-title">Create a new attendance club</h2>
        <p className="mt-1 text-sm text-mute">
          Start fresh attendance tracking, purchase matching, and payment chasing for {societyName}.
        </p>
        <form action={createSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="club-slug" className="label">Club slug</label>
            <input
              id="club-slug"
              name="slug"
              type="text"
              className="field"
              defaultValue={societyName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}
              placeholder="e.g. judo"
              maxLength={48}
              required
            />
          </div>
          {createState.error ? <p role="alert" className="field-error">{createState.error}</p> : null}
          <button type="submit" className="btn-secondary" disabled={creating}>
            {creating ? "Creating…" : "Create attendance club"}
          </button>
        </form>
      </section>
    </div>
  );
}
