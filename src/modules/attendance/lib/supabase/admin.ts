import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/server/env";

let cached: SupabaseClient | null = null;

/**
 * Service-role Supabase client for attendance tables (person, session,
 * attendance_record, purchase, product, chase_email, club, admin, etc.).
 * Supports both societyOS (`SUPABASE_URL`) and society-copilot (`NEXT_PUBLIC_SUPABASE_URL`).
 */
export function createAdminClient(): SupabaseClient {
  const url = env("SUPABASE_URL") || env("NEXT_PUBLIC_SUPABASE_URL");
  const key = env("SUPABASE_SECRET_KEY");
  if (!url) throw new Error("SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) is not set");
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set");
  cached ??= createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}
