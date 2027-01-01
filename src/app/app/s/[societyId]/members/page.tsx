import Link from "next/link";
import { notFound } from "next/navigation";
import { inviteAction, removeMemberAction, revokeInviteAction, setRoleAction } from "@/app/app/actions";
import { InviteForm, MemberRow } from "@/components/workspace/forms";
import { formatLongDate } from "@/domain/rules/presets";
import { requireSession } from "@/server/db/session";
import { getSociety, listInvites, listMembers } from "@/server/store/workspace";

export default async function MembersPage({ params }: { params: Promise<{ societyId: string }> }) {
  const { societyId } = await params;
  const session = await requireSession(`/app/s/${societyId}/members`);
  const society = await getSociety(session, societyId);
  if (!society) notFound();
  const owner = society.role === "owner";
  const [members, invites] = await Promise.all([listMembers(session, society.id), owner ? listInvites(session, society.id) : []]);

  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6 sm:py-12">
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link href={`/app/s/${society.id}`} className="text-accent underline underline-offset-4">{society.name}</Link>
      </nav>
      <h1 className="mt-3 page-title">Admins &amp; members</h1>
      <p className="mt-3 max-w-prose leading-relaxed text-mute">
        A society can have multiple Admins (Owners). Admins manage members, board settings and attendance access. Committee can plan events and edit the board. Viewers can read.
      </p>
      <p className="mt-2 text-sm text-mute">
        Current admins: <span className="num font-semibold text-ink">{members.filter((m) => m.role === "owner").length}</span>
      </p>

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_24rem]">
        <section aria-label="Current members">
          <ul className="divide-y divide-line border-y border-line">
            {members.map((m) => (
              <MemberRow
                key={m.userId}
                email={m.email}
                role={m.role}
                isSelf={m.userId === session.user.id}
                canManage={owner}
                setRole={setRoleAction.bind(null, society.id, m.userId)}
                remove={removeMemberAction.bind(null, society.id, m.userId)}
              />
            ))}
          </ul>

          {owner && invites.length > 0 ? (
            <>
              <h2 className="mt-10 section-title">Pending invites</h2>
              <ul className="mt-3 divide-y divide-line border-y border-line">
                {invites.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <p className="min-w-0 break-all">
                      {i.email} <span className="text-sm text-mute">· {i.role} · expires {formatLongDate(i.expiresAt.slice(0, 10))}</span>
                    </p>
                    <form action={revokeInviteAction.bind(null, society.id, i.id)}>
                      <button type="submit" className="btn-quiet" aria-label={`Revoke invite for ${i.email}`}>Revoke</button>
                    </form>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>

        {owner ? (
          <section aria-labelledby="invite-h" className="sheet self-start p-4 sm:p-6">
            <h2 id="invite-h" className="section-title">Add an admin or member</h2>
            <p className="mt-1 text-sm text-mute">
              Existing SocOS accounts are added immediately. New addresses receive a one-time sign-in invite link.
            </p>
            <div className="mt-4"><InviteForm action={inviteAction.bind(null, society.id)} /></div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
