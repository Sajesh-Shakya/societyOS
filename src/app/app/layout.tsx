import type { Metadata } from "next";
import Link from "next/link";
import { authConfigured, getSession } from "@/server/db/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Workspace", robots: { index: false, follow: false } };

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  if (!authConfigured()) {
    return (
      <div className="mx-auto max-w-prose px-4 py-12 sm:px-6">
        <h1 className="font-display text-3xl font-medium">Workspaces are not set up yet</h1>
        <p className="mt-3 text-mute">This deployment has no database configured. The sandbox works without one.</p>
        <Link href="/sandbox" className="btn-primary mt-6">Open the sandbox</Link>
      </div>
    );
  }
  // Signed-out visitors are redirected by the page itself, which knows the path to return to.
  const session = await getSession();
  if (!session) return children;
  const { user } = session;
  return (
    <>
      <div className="no-print border-b border-line bg-wash">
        <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 text-sm sm:px-6">
          <Link href="/app" className="font-semibold underline-offset-4 hover:underline">Your societies</Link>
          <form action="/auth/signout" method="post" className="flex min-w-0 items-center gap-3">
            <span className="truncate text-mute">{user.email}</span>
            <button type="submit" className="btn-quiet">Sign out</button>
          </form>
        </div>
      </div>
      {children}
    </>
  );
}
