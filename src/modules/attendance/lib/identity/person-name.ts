import { NAME_MAX, NAME_TOO_LONG_ERROR } from "@/modules/attendance/lib/identity/walk-in-schema";

export const NAME_REQUIRED_ERROR = "Enter a name";

/**
 * Cleans a typed person name (trim, collapse internal whitespace) and checks
 * it. A single word is allowed: the people review flags one-word names but an
 * admin may genuinely want one.
 */
export function parsePersonName(raw: string): { ok: true; name: string } | { ok: false; error: string } {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: NAME_REQUIRED_ERROR };
  if (name.length > NAME_MAX) return { ok: false, error: NAME_TOO_LONG_ERROR };
  return { ok: true, name };
}
