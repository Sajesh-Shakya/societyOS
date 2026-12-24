import type { PlacementZone } from "../domain/catalogue";
import type { Decoration } from "../domain/schema";

/** The decoration being edited and its print zone; dragging reports a new offset in mm, and pressing another decoration in the zone selects it. */
export interface DragTarget {
  zone: PlacementZone;
  id: string;
  onMove: (offsetXMm: number, offsetYMm: number, id?: string) => void;
  onSelect?: (id: string) => void;
  /** Resize or turn the decoration being edited (the handles on the 3D model). */
  onChange?: (patch: Partial<Pick<Decoration, "widthMm" | "heightMm" | "rotationDeg">>) => void;
  onRemove?: () => void;
}

/** The area a decoration's centre line can be dragged over: the zone's print area widened by its roam, in mm from the zone's top-left. */
export function roamBox(zone: PlacementZone) {
  return { x: -zone.roam.left, y: -zone.roam.up, w: zone.maxWidthMm + zone.roam.left + zone.roam.right, h: zone.maxHeightMm + zone.roam.up + zone.roam.down };
}

/** artwork id -> data URL usable in <img>, SVG <image> and three.js textures. Image contexts never run SVG script. */
export type ArtworkSources = Record<string, string>;

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

export const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-transparent px-5 py-2 text-[15px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55";
export const btnPrimary = `${btn} bg-accent text-white hover:bg-accent-hover`;
export const btnGhost = `${btn} border-ink/25 bg-card text-ink hover:border-ink/60`;
export const input = "min-h-11 w-full rounded-xl border border-ink/25 bg-card px-3.5 py-2 text-[15px] text-ink placeholder:text-mute/80 hover:border-ink/45 focus:border-accent";
export const label = "mb-1 block text-sm font-semibold text-ink";
export const card = "rounded-tile bg-card p-5 sm:p-6";

export async function postJson<T = Record<string, unknown>>(url: string, body: unknown, method = "POST"): Promise<T> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
  return data;
}
