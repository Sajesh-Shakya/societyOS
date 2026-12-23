/**
 * Original artwork uploads. The raw file is stored untouched for the factory (never a screenshot).
 * Type is decided by sniffing the bytes, not by the client-declared MIME or file extension.
 */
import { createHash } from "node:crypto";
import { adapters } from "../adapters";
import { db, newId, nowIso } from "./db";
import type { ArtworkRow } from "./types";

export const ARTWORK_LIMITS = { rasterBytes: 8 * 1024 * 1024, svgBytes: 1024 * 1024 } as const;
export const ARTWORK_MIMES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"] as const;
export type ArtworkMime = (typeof ARTWORK_MIMES)[number];

export class ArtworkError extends Error {}

const startsWith = (b: Uint8Array, sig: number[], offset = 0) => sig.every((v, i) => b[offset + i] === v);

export function sniffArtworkMime(bytes: Uint8Array): ArtworkMime | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  let head: string;
  try {
    head = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, 4096));
  } catch {
    // A multi-byte character may be cut at the 4096 boundary; retry leniently only for the sniff.
    head = new TextDecoder("utf-8").decode(bytes.subarray(0, 4096));
    if (head.includes("\u0000")) return null;
  }
  const trimmed = head.replace(/^\uFEFF/, "").trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(trimmed)) return "image/svg+xml";
  return null;
}

export function validateArtwork(bytes: Uint8Array): ArtworkMime {
  if (!bytes.length) throw new ArtworkError("The file is empty");
  const mime = sniffArtworkMime(bytes);
  if (!mime) throw new ArtworkError("Upload an SVG, PNG, JPG or WebP file");
  const cap = mime === "image/svg+xml" ? ARTWORK_LIMITS.svgBytes : ARTWORK_LIMITS.rasterBytes;
  if (bytes.length > cap) throw new ArtworkError(`File is too large (max ${cap / 1024 / 1024} MB for ${mime === "image/svg+xml" ? "SVG" : "images"})`);
  return mime;
}

const EXT: Record<ArtworkMime, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/svg+xml": "svg" };

/** Keeps a readable, header-safe filename; the stored object key never contains user input. */
export function safeFilename(name: string, mime: ArtworkMime): string {
  const base = name.replace(/\.[^.]*$/, "").replace(/[^A-Za-z0-9 _.-]/g, "").trim().slice(0, 60) || "artwork";
  return `${base}.${EXT[mime]}`;
}

export async function storeArtwork(filename: string, bytes: Uint8Array): Promise<ArtworkRow> {
  const mime = validateArtwork(bytes);
  const id = newId();
  const row: ArtworkRow = {
    id,
    storage_path: `artwork/${id}.${EXT[mime]}`,
    original_filename: safeFilename(filename, mime),
    mime,
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    created_at: nowIso(),
  };
  await adapters().storage().put(row.storage_path, bytes, mime);
  await db().insert("merch_artwork", row);
  return row;
}

export async function getArtwork(id: string): Promise<ArtworkRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return (await db().find("merch_artwork", { id }))[0] ?? null;
}

export async function readArtwork(row: ArtworkRow): Promise<Uint8Array | null> {
  return (await adapters().storage().get(row.storage_path))?.bytes ?? null;
}
