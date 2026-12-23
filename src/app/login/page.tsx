import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signIn } from "@/app/app/actions";
import { LoginForm } from "@/components/workspace/forms";
import { authConfigured, getSession, safeNextPath } from "@/server/db/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const target = safeNextPath(next);
  if (await getSession()) redirect(target);
  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <p className="eyebrow">Society workspace</p>
      <h1 className="mt-3 font-serif text-4xl font-medium tracking-tight">Sign in</h1>
      <p className="mt-3 leading-relaxed text-mute">
        We email you a link instead of asking for a password. New here? The same link creates your account.
      </p>
      {error ? (
        <p role="alert" className="mt-5 rounded-[3px] border border-stop/40 bg-stop-soft px-3 py-2 text-sm font-medium text-stop">
          That sign-in link did not work. Links expire after an hour, work once, and must be opened in the browser you requested them from. Request a new one below.
        </p>
      ) : null}
      {authConfigured() ? (
        <LoginForm action={signIn} next={target} />
      ) : (
        <p className="mt-6 rounded-[3px] border border-warn/40 bg-warn-soft px-3 py-2 text-sm text-warn">
          Sign-in is not set up on this deployment yet. The sandbox works without an account.
        </p>
      )}
    </div>
  );
}
