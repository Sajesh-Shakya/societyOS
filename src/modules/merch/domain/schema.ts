/**
 * Zod schemas for the versioned design config. Saved versions are immutable; when the shape of the
 * config changes, bump DESIGN_SCHEMA_VERSION and add a step to MIGRATIONS so old versions still load.
 */
import { z } from "zod";
import { CATALOGUE, PANEL_IDS, SIZES, STYLE_IDS, ZONE_IDS, allPanels, defaultLayoutId, designPanels, getStyle, layoutsFor, type PanelId, type PlacementZone } from "./catalogue";
import { HEX_RE } from "./colour";
import { METHOD_IDS, legacyMethod } from "./decoration";

export const DESIGN_SCHEMA_VERSION = 4;

const hex = z.string().regex(HEX_RE, "Use a 6-digit hex colour like #13294B").transform((s) => s.toUpperCase());
const shortText = (max: number) => z.string().trim().max(max);

export const FONT_IDS = ["block", "impact", "condensed", "sans", "rounded", "varsity", "slab", "serif", "stencil", "mono", "script", "marker"] as const;
/** A personalised text decoration is a placeholder: each roster row's name or number replaces it. */
export const PERSONALISE_IDS = ["none", "name", "number"] as const;
export const ROSTER_MAX = 300;
export const DECORATIONS_MAX = 12;

export const decorationSchema = z
  .object({
    id: z.string().min(1).max(40),
    zoneId: z.enum(ZONE_IDS),
    kind: z.enum(["logo", "text"]),
    method: z.enum(METHOD_IDS),
    artworkId: z.string().uuid().optional(),
    text: shortText(40).optional(),
    font: z.enum(FONT_IDS).default("block"),
    colour: hex.default("#FFFFFF"),
    widthMm: z.number().int().min(10).max(700),
    heightMm: z.number().int().min(10).max(700),
    /** Position inside the zone, mm from the zone's default spot (x to the viewer's right, y downwards). */
    offsetXMm: z.number().int().min(-700).max(700).default(0),
    offsetYMm: z.number().int().min(-700).max(700).default(0),
    /** Clockwise as viewed, about the artwork's centre. */
    rotationDeg: z.number().int().min(-180).max(180).default(0),
    personalise: z.enum(PERSONALISE_IDS).default("none"),
  })
  .superRefine((d, ctx) => {
    if (d.kind === "logo" && !d.artworkId) ctx.addIssue({ code: "custom", path: ["artworkId"], message: "Logo decorations need an uploaded original artwork file" });
    if (d.kind === "logo" && d.personalise !== "none") ctx.addIssue({ code: "custom", path: ["personalise"], message: "Only text can be personalised" });
    if (d.kind === "text" && !d.text) ctx.addIssue({ code: "custom", path: ["text"], message: "Text decorations need text" });
  });
export type Decoration = z.infer<typeof decorationSchema>;

export const rosterRowSchema = z.object({
  name: shortText(24).default(""),
  number: shortText(4).default(""),
  size: z.enum(SIZES),
  qty: z.number().int().min(1).max(50).default(1),
});
export type RosterRow = z.infer<typeof rosterRowSchema>;

export const designConfigSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  styleId: z.enum(STYLE_IDS),
  variantId: z.string().max(40).nullable().default(null),
  layoutId: z.string().max(40).default("solid"),
  name: shortText(80).min(1, "Give the design a name"),
  colours: z.partialRecord(z.enum(PANEL_IDS), hex),
  fabric: z.object({ gsm: z.number().int().min(0).max(800), composition: shortText(120).min(1) }),
  trims: z.object({
    neckLabel: shortText(200).default(""),
    careLabel: shortText(200).default(""),
    hangTag: shortText(200).default(""),
    notes: shortText(600).default(""),
  }),
  decorations: z.array(decorationSchema).max(DECORATIONS_MAX),
  sizeChart: z.object({
    unit: z.enum(["cm", "in"]).default("cm"),
    /** measure key -> size -> value in cm. Only edited cells are stored. */
    overrides: z.record(z.string().max(40), z.partialRecord(z.enum(SIZES), z.number().min(1).max(200))).default({}),
  }),
  /** Per-person names, numbers and sizes for a team order. Only what is printed on the garment. */
  roster: z.array(rosterRowSchema).max(ROSTER_MAX).default([]),
});
export type DesignConfig = z.infer<typeof designConfigSchema>;

type Raw = Record<string, unknown>;
/** Each step upgrades a config from version N to N+1. Never edit an old step; add a new one. */
const MIGRATIONS: Record<number, (raw: Raw) => Raw> = {
  // v1 kept colours under `panelColors`, GSM/composition at the top level and had no trims or size chart.
  1: (raw) => ({
    schemaVersion: 2,
    styleId: raw.styleId,
    variantId: raw.variantId ?? null,
    name: raw.name,
    colours: raw.panelColors ?? {},
    fabric: { gsm: raw.gsm, composition: raw.composition },
    trims: {},
    decorations: raw.decorations ?? [],
    sizeChart: {},
  }),
  // v2 had one fixed panel layout per style, decorations fixed in their zone and no roster.
  2: (raw) => {
    const style = getStyle(String(raw.styleId));
    return { ...raw, schemaVersion: 3, layoutId: style ? defaultLayoutId(style) : "solid", roster: [] };
  },
  // v3 named seven factory processes; v4 has two methods, printed and embroidered.
  3: (raw) => ({
    ...raw,
    schemaVersion: 4,
    decorations: Array.isArray(raw.decorations) ? raw.decorations.map((d: Raw) => (d && typeof d === "object" ? { ...d, method: legacyMethod(d.method) } : d)) : raw.decorations,
  }),
};

export class DesignConfigError extends Error {
  constructor(message: string, public issues: string[] = []) {
    super(message);
  }
}

export function migrateDesignConfig(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") throw new DesignConfigError("Design config must be an object");
  let cur = raw as Raw;
  let version = typeof cur.schemaVersion === "number" ? cur.schemaVersion : 1;
  if (version > DESIGN_SCHEMA_VERSION) throw new DesignConfigError(`Design config version ${version} is newer than this app supports`);
  while (version < DESIGN_SCHEMA_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) throw new DesignConfigError(`No migration from design config version ${version}`);
    cur = step(cur);
    version += 1;
  }
  return cur;
}

/** Migrate, validate the shape, then validate against the catalogue (zones, sizes, GSM, panels). */
export function parseDesignConfig(raw: unknown): DesignConfig {
  const parsed = designConfigSchema.safeParse(migrateDesignConfig(raw));
  if (!parsed.success) {
    throw new DesignConfigError("Invalid design", parsed.error.issues.map((i) => `${i.path.join(".") || "design"}: ${i.message}`));
  }
  const cfg = parsed.data;
  const style = CATALOGUE[cfg.styleId];
  const issues: string[] = [];
  if (cfg.variantId && !style.variants.some((v) => v.id === cfg.variantId)) issues.push(`variantId: ${style.name} has no "${cfg.variantId}" variant`);
  if (layoutsFor(style).length ? !layoutsFor(style).some((l) => l.id === cfg.layoutId) : cfg.layoutId !== "solid") issues.push(`layoutId: ${style.name} has no "${cfg.layoutId}" layout`);
  // Colours of panels the current layout hides are kept, so switching layouts back restores them.
  const panelIds = new Set<PanelId>(allPanels(style).map((p) => p.id));
  for (const key of Object.keys(cfg.colours) as PanelId[]) if (!panelIds.has(key)) issues.push(`colours.${key}: ${style.name} has no such panel`);
  if (!style.gsmOptions.includes(cfg.fabric.gsm)) issues.push(`fabric.gsm: choose one of ${style.gsmOptions.join(", ")}`);
  const measureKeys = new Set(style.measures.map((m) => m.key));
  for (const key of Object.keys(cfg.sizeChart.overrides)) if (!measureKeys.has(key)) issues.push(`sizeChart.${key}: unknown measurement`);
  if (new Set(cfg.decorations.map((d) => d.id)).size !== cfg.decorations.length) issues.push("decorations: each decoration needs its own id");
  for (const d of cfg.decorations) {
    const z = style.zones.find((x) => x.id === d.zoneId);
    if (!z) { issues.push(`decorations: ${style.name} has no ${d.zoneId} zone`); continue; }
    const max = zoneMaxSize(z), turned = rotatedExtent(d);
    if (d.widthMm > max.widthMm || d.heightMm > max.heightMm) issues.push(`decorations: ${z.label} is limited to ${max.widthMm} x ${max.heightMm} mm`);
    else if (turned.widthMm > max.widthMm || turned.heightMm > max.heightMm) issues.push(`decorations: ${z.label} artwork is too large for its panel at ${d.rotationDeg} degrees`);
    else {
      const o = clampOffset(z, d, d.offsetXMm, d.offsetYMm);
      if (o.x !== d.offsetXMm || o.y !== d.offsetYMm) issues.push(`decorations: ${z.label} artwork is placed off the panel`);
    }
  }
  const sizes = new Set<string>(style.shape.kind === "beanie" ? ["M"] : SIZES);
  if (cfg.roster.some((r) => !sizes.has(r.size))) issues.push(`roster: ${style.name} is one size`);
  if (issues.length) throw new DesignConfigError("Invalid design", issues);
  return cfg;
}

export function defaultDesignConfig(styleId: string): DesignConfig {
  const style = getStyle(styleId) ?? CATALOGUE.hoodie;
  return {
    schemaVersion: DESIGN_SCHEMA_VERSION,
    styleId: style.id,
    variantId: style.variants[0]?.id ?? null,
    layoutId: defaultLayoutId(style),
    name: `Society ${style.name}`,
    colours: Object.fromEntries(designPanels(style, defaultLayoutId(style)).map((p) => [p.id, p.defaultHex])),
    fabric: { gsm: style.defaultGsm, composition: style.compositions[0] },
    trims: { neckLabel: "", careLabel: "", hangTag: "", notes: "" },
    decorations: [],
    sizeChart: { unit: "cm", overrides: {} },
    roster: [],
  };
}

/** Zones where artwork hangs from the top edge; the rest centre it vertically. */
export function topAligned(zoneId: string): boolean {
  return zoneId === "centre-chest" || zoneId === "full-back" || zoneId.endsWith("sleeve");
}

/** The largest artwork a zone takes: its standard print area plus the room around it on the same panel. */
export function zoneMaxSize(zone: PlacementZone): { widthMm: number; heightMm: number } {
  return { widthMm: zone.maxWidthMm + zone.roam.left + zone.roam.right, heightMm: zone.maxHeightMm + zone.roam.up + zone.roam.down };
}

type Sized = { widthMm: number; heightMm: number; rotationDeg?: number };

/** Width and height of the upright box around artwork once it is turned. */
export function rotatedExtent(d: Sized): { widthMm: number; heightMm: number } {
  const t = ((d.rotationDeg ?? 0) * Math.PI) / 180, c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t));
  const r = (n: number) => Math.round(n * 1000) / 1000;
  return { widthMm: r(d.widthMm * c + d.heightMm * s), heightMm: r(d.widthMm * s + d.heightMm * c) };
}

/** The size scaled down, if needed, so the artwork still fits its panel at the angle it is turned to. */
export function fitToZone<T extends Sized>(zone: PlacementZone, d: T): T {
  const max = zoneMaxSize(zone), e = rotatedExtent(d);
  const k = Math.min(1, max.widthMm / e.widthMm, max.heightMm / e.heightMm);
  if (k >= 1) return d;
  const out = { ...d, widthMm: Math.max(10, Math.floor(d.widthMm * k)), heightMm: Math.max(10, Math.floor(d.heightMm * k)) };
  // The 10 mm minimum can stop a thin side shrinking in proportion; the long side then gives way until the turned box fits.
  const fits = () => { const t = rotatedExtent(out); return t.widthMm <= max.widthMm && t.heightMm <= max.heightMm; };
  while (!fits() && (out.widthMm > 10 || out.heightMm > 10)) {
    if (out.widthMm >= out.heightMm) out.widthMm -= 1;
    else out.heightMm -= 1;
  }
  return out;
}

/** Keeps a decoration on its panel: its box, turned to its angle, stays inside the zone's print area widened by how far the zone lets artwork roam. */
export function clampOffset(zone: PlacementZone, size: Sized, x: number, y: number): { x: number; y: number } {
  const e = rotatedExtent(size);
  // The artwork turns about its centre, which the standard position puts on the zone's centre line.
  const centreY0 = topAligned(zone.id) ? size.heightMm / 2 : zone.maxHeightMm / 2;
  const range = (lo: number, hi: number): [number, number] => (lo <= hi ? [Math.ceil(lo), Math.floor(hi)] : [Math.round((lo + hi) / 2), Math.round((lo + hi) / 2)]);
  const [x0, x1] = range(-zone.roam.left - zone.maxWidthMm / 2 + e.widthMm / 2, zone.maxWidthMm / 2 + zone.roam.right - e.widthMm / 2);
  const [y0, y1] = range(-zone.roam.up + e.heightMm / 2 - centreY0, zone.maxHeightMm + zone.roam.down - e.heightMm / 2 - centreY0);
  const c = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v))) || 0;
  return { x: c(x, x0, x1), y: c(y, y0, y1) };
}

/** Centre of a decoration in its zone, mm right of the zone's centre line and below its top edge. */
export function decorationCentre(zone: PlacementZone, d: { heightMm: number; offsetXMm?: number; offsetYMm?: number }): { x: number; y: number } {
  return { x: d.offsetXMm ?? 0, y: (d.offsetYMm ?? 0) + (topAligned(zone.id) ? d.heightMm : zone.maxHeightMm) / 2 };
}
/** The clamped offset that puts a decoration's centre at a point given as in `decorationCentre`. */
export function offsetForCentre(zone: PlacementZone, d: Sized, x: number, y: number): { x: number; y: number } {
  return clampOffset(zone, d, x, y - (topAligned(zone.id) ? d.heightMm : zone.maxHeightMm) / 2);
}

/** The design as one roster member will receive it: personalised text swapped for their name or number. */
export function personalisedConfig(cfg: DesignConfig, row: RosterRow | null | undefined): DesignConfig {
  if (!row) return cfg;
  return {
    ...cfg,
    decorations: cfg.decorations.map((d) => {
      const text = d.personalise === "name" ? row.name : d.personalise === "number" ? row.number : "";
      return text ? { ...d, text } : d;
    }),
  };
}

/** Roster lines missing a name or number that a personalised decoration needs. */
export function rosterGaps(cfg: DesignConfig): number {
  const needs = new Set(cfg.decorations.map((d) => d.personalise));
  return cfg.roster.filter((r) => (needs.has("name") && !r.name) || (needs.has("number") && !r.number)).length;
}

export function rosterUnits(cfg: DesignConfig): number {
  return cfg.roster.reduce((n, r) => n + r.qty, 0);
}

/** Colour of a panel with the catalogue default as fallback. */
export function panelColour(cfg: DesignConfig, panel: PanelId): string {
  const style = CATALOGUE[cfg.styleId];
  return cfg.colours[panel] ?? allPanels(style).find((p) => p.id === panel)?.defaultHex ?? cfg.colours.body ?? style.panels[0].defaultHex;
}
