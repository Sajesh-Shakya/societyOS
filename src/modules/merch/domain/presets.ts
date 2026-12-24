/**
 * Preset designs: starting layouts of placeholder text and logos a designer then edits.
 * Sizes are mm; positions are offsets from each placement's standard spot, as in a saved design.
 */
import type { GarmentStyle, ZoneId } from "./catalogue";
import type { MethodId } from "./decoration";
import { clampOffset, zoneMaxSize, type Decoration } from "./schema";

interface PresetItem {
  zone: ZoneId;
  kind: "text" | "logo";
  text?: string;
  font?: Decoration["font"];
  method: MethodId;
  w: number;
  h: number;
  x?: number;
  y?: number;
  rotate?: number;
  personalise?: Decoration["personalise"];
}
export interface DesignPreset { id: string; label: string; blurb: string; items: PresetItem[] }

const TOP_PRESETS: DesignPreset[] = [
  {
    id: "club-crest", label: "Club crest", blurb: "Crest on the chest, society name across the back.",
    items: [
      { zone: "left-chest", kind: "logo", method: "embroidery", w: 90, h: 90 },
      { zone: "full-back", kind: "text", text: "SOCIETY NAME", font: "varsity", method: "print", w: 320, h: 70, y: 20 },
      { zone: "full-back", kind: "text", text: "EST. 2026", font: "varsity", method: "print", w: 150, h: 34, y: 105 },
    ],
  },
  {
    id: "varsity", label: "Varsity", blurb: "Arched-style chest lettering with a sleeve number.",
    items: [
      { zone: "centre-chest", kind: "text", text: "VARSITY", font: "slab", method: "print", w: 280, h: 90 },
      { zone: "centre-chest", kind: "text", text: "ATHLETICS", font: "condensed", method: "print", w: 180, h: 36, y: 100 },
      { zone: "right-sleeve", kind: "text", text: "26", font: "varsity", method: "embroidery", w: 80, h: 70 },
    ],
  },
  {
    id: "team-kit", label: "Team kit", blurb: "Crest, plus each player's name and number on the back.",
    items: [
      { zone: "left-chest", kind: "logo", method: "embroidery", w: 80, h: 80 },
      { zone: "right-chest", kind: "text", text: "10", font: "block", method: "print", w: 70, h: 60, personalise: "number" },
      { zone: "full-back", kind: "text", text: "SURNAME", font: "block", method: "print", w: 280, h: 60, personalise: "name" },
      { zone: "full-back", kind: "text", text: "10", font: "block", method: "print", w: 200, h: 230, y: 80, personalise: "number" },
    ],
  },
  {
    id: "tour", label: "Tour / event", blurb: "Big front logo, tour name and stops on the back.",
    items: [
      { zone: "centre-chest", kind: "logo", method: "print", w: 220, h: 200 },
      { zone: "full-back", kind: "text", text: "TOUR 2026", font: "impact", method: "print", w: 300, h: 90, y: 10 },
      { zone: "full-back", kind: "text", text: "LONDON  BATH  EXETER", font: "sans", method: "print", w: 300, h: 30, y: 115 },
    ],
  },
  {
    id: "minimal", label: "Minimal", blurb: "Small embroidered wordmark and a detail at the neck.",
    items: [
      { zone: "left-chest", kind: "text", text: "SOCIETY", font: "sans", method: "embroidery", w: 95, h: 24 },
      { zone: "hood-collar", kind: "text", text: "EST. 2026", font: "sans", method: "embroidery", w: 70, h: 18 },
    ],
  },
  {
    id: "script", label: "Script & sleeve", blurb: "Angled script across the chest with lettering down the sleeve.",
    items: [
      { zone: "centre-chest", kind: "text", text: "Society", font: "script", method: "print", w: 270, h: 110, y: 20, rotate: -8 },
      { zone: "left-sleeve", kind: "text", text: "LONDON", font: "condensed", method: "print", w: 80, h: 30, y: 60, rotate: 90 },
    ],
  },
];

const BEANIE_PRESETS: DesignPreset[] = [
  { id: "cuff-crest", label: "Cuff crest", blurb: "Embroidered crest on the cuff.", items: [{ zone: "beanie-cuff", kind: "logo", method: "embroidery", w: 60, h: 46 }] },
  { id: "cuff-wordmark", label: "Cuff wordmark", blurb: "Embroidered name on the cuff.", items: [{ zone: "beanie-cuff", kind: "text", text: "SOCIETY", font: "block", method: "embroidery", w: 100, h: 28 }] },
];

export function presetsFor(style: GarmentStyle): DesignPreset[] {
  return style.shape.kind === "beanie" ? BEANIE_PRESETS : TOP_PRESETS;
}

/** A neutral crest the studio uploads as the placeholder logo; the designer replaces it with their own file. */
export const PLACEHOLDER_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><path d="M100 8 180 34v62c0 48-33 82-80 96-47-14-80-48-80-96V34z" fill="#ffffff" stroke="#111827" stroke-width="8"/><path d="M100 30 160 50v46c0 36-24 62-60 74-36-12-60-38-60-74V50z" fill="#111827"/><text x="100" y="98" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="26" fill="#ffffff">YOUR</text><text x="100" y="128" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="26" fill="#ffffff">LOGO</text></svg>`;

/** The preset as decorations for a style: placements the style lacks are left out and sizes are held to what each placement takes. */
export function presetDecorations(style: GarmentStyle, preset: DesignPreset, logoArtworkId: string, ink: (zone: ZoneId) => string): Decoration[] {
  return preset.items.flatMap((item, i): Decoration[] => {
    const zone = style.zones.find((z) => z.id === item.zone);
    if (!zone) return [];
    const max = zoneMaxSize(zone);
    // A rotated item needs its turned footprint to stay on the panel, so it is sized by its longer side.
    const k = Math.min(1, max.widthMm / item.w, max.heightMm / item.h, ...(item.rotate ? [max.widthMm / item.h, max.heightMm / item.w] : []));
    const size = { widthMm: Math.max(10, Math.round(item.w * k)), heightMm: Math.max(10, Math.round(item.h * k)) };
    const o = clampOffset(zone, size, item.x ?? 0, item.y ?? 0);
    return [{
      id: `${preset.id}-${i}`, zoneId: zone.id, kind: item.kind, method: item.method, font: item.font ?? "block", colour: ink(zone.id),
      ...(item.kind === "logo" ? { artworkId: logoArtworkId } : { text: item.text ?? "TEXT" }),
      ...size, offsetXMm: o.x, offsetYMm: o.y, rotationDeg: item.rotate ?? 0, personalise: item.personalise ?? "none",
    }];
  });
}
