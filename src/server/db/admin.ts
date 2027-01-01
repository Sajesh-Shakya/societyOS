import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env, isProduction } from "../env";

export class ConfigError extends Error {}

let admin: SupabaseClient | null = null;

/**
 * Service-role client. It bypasses RLS, so it is used only for: demo events, public FAQ reads by
 * share slug, rate limits, the email outbox, telemetry and cron. Never for a signed-in user's data.
 *
 * Returns null when Supabase is not configured outside production (callers use in-memory fallbacks).
 * In production a missing configuration is an error: we fail closed rather than lose data silently.
 */
export function adminClient(): SupabaseClient | null {
  const url = env("SUPABASE_URL") || env("NEXT_PUBLIC_SUPABASE_URL");
  const key = env("SUPABASE_SECRET_KEY");
  if (!url || !key) {
    if (isProduction()) throw new ConfigError("Supabase is not configured.");
    return null;
  }
  admin ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}
