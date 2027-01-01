import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "../env";

const supabaseUrl = () => env("SUPABASE_URL") || env("NEXT_PUBLIC_SUPABASE_URL");
const supabasePublishableKey = () => env("SUPABASE_PUBLISHABLE_KEY") || env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");

export const authConfigured = (): boolean => Boolean(supabaseUrl() && supabasePublishableKey());

/**
 * Client bound to the visitor's session cookies. It carries their JWT, so every query runs under
 * RLS as that user. Null when Supabase is not configured.
 */
export async function sessionClient(): Promise<SupabaseClient | null> {
  if (!authConfigured()) return null;
  const store = await cookies();
  return createServerClient(supabaseUrl(), supabasePublishableKey(), {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Server Components cannot write cookies; the middleware refreshes the session instead.
        }
      },
    },
  });
}

export interface SessionUser {
  id: string;
  email: string;
}

export interface Session {
  db: SupabaseClient;
  user: SessionUser;
}

/** The signed-in user, verified with the auth server rather than read from the cookie. */
export async function getSession(): Promise<Session | null> {
  const db = await sessionClient();
  if (!db) return null;
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) return null;
  return { db, user: { id: data.user.id, email: data.user.email ?? "" } };
}

/** Only same-site paths are followed after sign-in, so a crafted link cannot redirect elsewhere. */
export function safeNextPath(next: unknown, fallback = "/app"): string {
  return typeof next === "string" && /^\/(?![/\\])[\w\-./?=&%]*$/.test(next) ? next : fallback;
}

export async function requireSession(next: string): Promise<Session> {
  const session = await getSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(safeNextPath(next))}`);
  return session;
}
