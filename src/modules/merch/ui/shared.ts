import type { PlacementZone } from "../domain/catalogue";
import type { Decoration } from "../domain/schema";

/** The print zone being edited; dragging inside it reports a new offset in mm. */
export interface DragTarget { zone: PlacementZone; onMove: (offsetXMm: number, offsetYMm: number) => void }

export const FONT_STACK: Record<Decoration["font"], string> = {
  block: "'Arial Black', Impact, 'Helvetica Neue', Arial, sans-serif",
  varsity: "Rockwell, 'Roboto Slab', Georgia, serif",
  serif: "Georgia, 'Times New Roman', serif",
  script: "'Brush Script MT', 'Snell Roundhand', cursive",
};
export const FONT_LABEL: Record<Decoration["font"], string> = { block: "Block", varsity: "Varsity slab", serif: "Serif", script: "Script" };

/** artwork id -> data URL usable in <img>, SVG <image> and three.js textures. Image contexts never run SVG script. */
export type ArtworkSources = Record<string, string>;

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

export const btn = "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50";
export const btnPrimary = `${btn} bg-ink text-white hover:bg-black`;
export const btnGhost = `${btn} border border-line bg-white text-ink hover:border-ink`;
export const input = "min-h-[44px] w-full rounded-lg border border-line bg-white px-3 text-sm text-ink placeholder:text-mute focus:border-ink focus:outline-none";
export const label = "mb-1 block text-xs font-semibold text-mute";
export const card = "rounded-2xl border border-line bg-white p-4 sm:p-5";

export async function postJson<T = Record<string, unknown>>(url: string, body: unknown, method = "POST"): Promise<T> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
  return data;
}
