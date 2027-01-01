export function cn(...inputs: Array<string | false | null | undefined>): string {
  return inputs.filter(Boolean).join(" ");
}

export function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export function normalizeCid(raw: string): string {
  const trimmed = raw.trim();
  return /^\d+$/.test(trimmed) && trimmed.length < 8 ? trimmed.padStart(8, "0") : trimmed;
}

const VALID_CID = /^(\d{8}|ICUPID\d+)$/;
export function normalizeCidOrNull(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const n = normalizeCid(raw).toUpperCase();
  return VALID_CID.test(n) ? n : null;
}
