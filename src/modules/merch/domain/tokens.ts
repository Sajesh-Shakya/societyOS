/** Supplier portal links: the raw token is shown once and only its SHA-256 hash is stored. */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function safeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  return ab.length === bb.length && ab.length > 0 && timingSafeEqual(ab, bb);
}

export interface LinkState { token_hash: string; expires_at: string; revoked_at: string | null }

export type LinkCheck = { ok: true } | { ok: false; reason: "invalid" | "expired" | "revoked" };

export function checkLink(link: LinkState | null | undefined, token: string, now: Date = new Date()): LinkCheck {
  if (!link || !TOKEN_RE.test(token) || !safeEqualHex(link.token_hash, hashToken(token))) return { ok: false, reason: "invalid" };
  if (link.revoked_at) return { ok: false, reason: "revoked" };
  if (new Date(link.expires_at).getTime() <= now.getTime()) return { ok: false, reason: "expired" };
  return { ok: true };
}

export function expiryFromNow(days: number, now: Date = new Date()): string {
  return new Date(now.getTime() + days * 86_400_000).toISOString();
}

/** Short human-friendly slug, e.g. for design and campaign URLs. Not a secret. */
export function randomSlug(bytes = 6): string {
  return randomBytes(bytes).toString("base64url").replace(/[-_]/g, "x").toLowerCase();
}
