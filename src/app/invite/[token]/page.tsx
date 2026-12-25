import type { Metadata } from "next";
import { acceptInviteAction } from "@/app/app/actions";
import { AcceptInviteForm } from "@/components/workspace/forms";
import { requireSession } from "@/server/db/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Accept invite", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { user } = await requireSession(`/invite/${token}`);
  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <p className="eyebrow">Society workspace</p>
      <h1 className="mt-3 font-display text-4xl font-medium tracking-tight">Join the society</h1>
      <p className="mt-3 leading-relaxed text-mute">
        You are signed in as <strong className="break-all text-ink">{user.email}</strong>. The invite only works for the address it was sent to.
      </p>
      <AcceptInviteForm action={acceptInviteAction.bind(null, token)} />
    </div>
  );
}
