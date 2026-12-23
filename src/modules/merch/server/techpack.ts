import { buildTechPack, type TechPack, type TechPackArtworkRef } from "../domain/techpack";
import { designArtwork, loadDesign } from "./designs";

export async function loadTechPack(slug: string, version?: number): Promise<TechPack | null> {
  const loaded = await loadDesign(slug, version);
  if (!loaded) return null;
  const rows = await designArtwork(loaded.config);
  const refs: Record<string, TechPackArtworkRef> = {};
  for (const [id, r] of Object.entries(rows)) refs[id] = { filename: r.original_filename, url: `/api/merch/artwork/${id}`, sha256: r.sha256, bytes: r.bytes, mime: r.mime };
  return buildTechPack(loaded.config, { slug: loaded.design.slug, version: loaded.version.version, createdAt: loaded.version.created_at }, refs);
}
