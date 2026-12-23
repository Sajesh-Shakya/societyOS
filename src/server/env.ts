import "server-only";

const PLACEHOLDER = /^(your-|changeme|xxx|<)/i;

/** Trimmed env value, with empty strings and template placeholders treated as unset. */
export function env(name: string): string {
  const value = (process.env[name] ?? "").trim();
  return PLACEHOLDER.test(value) ? "" : value;
}

export const isProduction = (): boolean => process.env.NODE_ENV === "production";
export const todayIso = (): string => new Date().toISOString().slice(0, 10);
