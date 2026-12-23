/** Immutable, versioned design saves behind a shareable slug. */
import { adapters } from "../adapters";
import { DESIGN_SCHEMA_VERSION, DesignConfigError, parseDesignConfig, type DesignConfig } from "../domain/schema";
import { generateToken, hashToken, randomSlug, safeEqualHex } from "../domain/tokens";
import { getArtwork } from "./artwork";
import { db, newId, nowIso, UniqueViolation } from "./db";
import type { ArtworkRow, DesignRow, DesignVersionRow } from "./types";

const PREVIEW_MAX_BYTES = 1_500_000;
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Accepts only a base64 PNG data URL captured by the studio; anything else is dropped. */
export function decodePreview(dataUrl: unknown): Uint8Array | null {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/png;base64,")) return null;
  const b64 = dataUrl.slice("data:image/png;base64,".length);
  if (b64.length > PREVIEW_MAX_BYTES * 1.4) return null;
  const bytes = new Uint8Array(Buffer.from(b64, "base64"));
  if (bytes.length > PREVIEW_MAX_BYTES || !PNG_SIG.every((v, i) => bytes[i] === v)) return null;
  return bytes;
}

export interface SaveDesignInput { slug?: string; editKey?: string; config: unknown; previews?: { front?: unknown; back?: unknown } }
export interface SaveDesignResult { slug: string; version: number; editKey?: string }

export async function saveDesign(input: SaveDesignInput): Promise<SaveDesignResult> {
  const cfg = parseDesignConfig(input.config);
  for (const d of cfg.decorations) {
    if (d.artworkId && !(await getArtwork(d.artworkId))) throw new DesignConfigError("Invalid design", [`decorations: artwork for ${d.zoneId} was not found, upload it again`]);
  }
  const store = db();
  let design: DesignRow | null = null;
  let editKey: string | undefined;
  if (input.slug && input.editKey) {
    const existing = (await store.find("merch_designs", { slug: input.slug }))[0];
    if (existing && safeEqualHex(existing.edit_key_hash, hashToken(input.editKey))) design = existing;
  }
  if (!design) {
    // No valid edit key: fork into a new design rather than touching someone else's.
    editKey = generateToken();
    design = { id: newId(), slug: randomSlug(9), name: cfg.name, style_id: cfg.styleId, edit_key_hash: hashToken(editKey), latest_version: 0, created_at: nowIso() };
    await store.insert("merch_designs", design);
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await store.find("merch_design_versions", { design_id: design.id });
    const version = existing.reduce((m, v) => Math.max(m, v.version), 0) + 1;
    const paths: { front: string | null; back: string | null } = { front: null, back: null };
    for (const side of ["front", "back"] as const) {
      const bytes = decodePreview(input.previews?.[side]);
      if (!bytes) continue;
      paths[side] = `previews/${design.id}/v${version}-${side}-${newId().slice(0, 8)}.png`;
      await adapters().storage().put(paths[side]!, bytes, "image/png");
    }
    const row: DesignVersionRow = {
      id: newId(), design_id: design.id, version, schema_version: DESIGN_SCHEMA_VERSION, config: cfg,
      preview_front_path: paths.front, preview_back_path: paths.back, created_at: nowIso(),
    };
    try {
      await store.insert("merch_design_versions", row);
    } catch (e) {
      if (e instanceof UniqueViolation) continue; // concurrent save took this version number
      throw e;
    }
    await store.update("merch_designs", { id: design.id }, { latest_version: version, name: cfg.name });
    return { slug: design.slug, version, editKey };
  }
  throw new Error("Could not save the design, please retry");
}

export interface LoadedDesign { design: DesignRow; version: DesignVersionRow; config: DesignConfig; versions: number[] }

export async function loadDesign(slug: string, version?: number): Promise<LoadedDesign | null> {
  if (!/^[a-z0-9]{6,24}$/.test(slug)) return null;
  const store = db();
  const design = (await store.find("merch_designs", { slug }))[0];
  if (!design) return null;
  const all = await store.find("merch_design_versions", { design_id: design.id });
  const row = version ? all.find((v) => v.version === version) : all.reduce<DesignVersionRow | null>((a, b) => (!a || b.version > a.version ? b : a), null);
  if (!row) return null;
  // Old versions are migrated on read; the stored row is never rewritten.
  return { design, version: row, config: parseDesignConfig(row.config), versions: all.map((v) => v.version).sort((a, b) => a - b) };
}

export async function loadDesignVersionById(versionId: string): Promise<LoadedDesign | null> {
  const store = db();
  const row = (await store.find("merch_design_versions", { id: versionId }))[0];
  if (!row) return null;
  const design = (await store.find("merch_designs", { id: row.design_id }))[0];
  if (!design) return null;
  return { design, version: row, config: parseDesignConfig(row.config), versions: [row.version] };
}

export async function designArtwork(cfg: DesignConfig): Promise<Record<string, ArtworkRow>> {
  const out: Record<string, ArtworkRow> = {};
  for (const d of cfg.decorations) {
    if (!d.artworkId) continue;
    const row = await getArtwork(d.artworkId);
    if (row) out[d.artworkId] = row;
  }
  return out;
}
