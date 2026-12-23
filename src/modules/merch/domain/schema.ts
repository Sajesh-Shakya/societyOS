/**
 * Zod schemas for the versioned design config. Saved versions are immutable; when the shape of the
 * config changes, bump DESIGN_SCHEMA_VERSION and add a step to MIGRATIONS so old versions still load.
 */
import { z } from "zod";
import { CATALOGUE, PANEL_IDS, SIZES, STYLE_IDS, ZONE_IDS, getStyle, type PanelId } from "./catalogue";
import { HEX_RE } from "./colour";
import { METHOD_IDS } from "./decoration";

export const DESIGN_SCHEMA_VERSION = 2;

const hex = z.string().regex(HEX_RE, "Use a 6-digit hex colour like #13294B").transform((s) => s.toUpperCase());
const shortText = (max: number) => z.string().trim().max(max);

export const FONT_IDS = ["block", "varsity", "serif", "script"] as const;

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
    widthMm: z.number().int().min(10).max(400),
    heightMm: z.number().int().min(10).max(400),
  })
  .superRefine((d, ctx) => {
    if (d.kind === "logo" && !d.artworkId) ctx.addIssue({ code: "custom", path: ["artworkId"], message: "Logo decorations need an uploaded original artwork file" });
    if (d.kind === "text" && !d.text) ctx.addIssue({ code: "custom", path: ["text"], message: "Text decorations need text" });
  });
export type Decoration = z.infer<typeof decorationSchema>;

export const designConfigSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  styleId: z.enum(STYLE_IDS),
  variantId: z.string().max(40).nullable().default(null),
  name: shortText(80).min(1, "Give the design a name"),
  colours: z.partialRecord(z.enum(PANEL_IDS), hex),
  fabric: z.object({ gsm: z.number().int().min(0).max(800), composition: shortText(120).min(1) }),
  trims: z.object({
    neckLabel: shortText(200).default(""),
    careLabel: shortText(200).default(""),
    hangTag: shortText(200).default(""),
    notes: shortText(600).default(""),
  }),
  decorations: z.array(decorationSchema).max(8),
  sizeChart: z.object({
    unit: z.enum(["cm", "in"]).default("cm"),
    /** measure key -> size -> value in cm. Only edited cells are stored. */
    overrides: z.record(z.string().max(40), z.partialRecord(z.enum(SIZES), z.number().min(1).max(200))).default({}),
  }),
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
  const panelIds = new Set<PanelId>(style.panels.map((p) => p.id));
  for (const key of Object.keys(cfg.colours) as PanelId[]) if (!panelIds.has(key)) issues.push(`colours.${key}: ${style.name} has no such panel`);
  if (!style.gsmOptions.includes(cfg.fabric.gsm)) issues.push(`fabric.gsm: choose one of ${style.gsmOptions.join(", ")}`);
  const measureKeys = new Set(style.measures.map((m) => m.key));
  for (const key of Object.keys(cfg.sizeChart.overrides)) if (!measureKeys.has(key)) issues.push(`sizeChart.${key}: unknown measurement`);
  const usedZones = new Set<string>();
  for (const d of cfg.decorations) {
    const z = style.zones.find((x) => x.id === d.zoneId);
    if (!z) { issues.push(`decorations: ${style.name} has no ${d.zoneId} zone`); continue; }
    if (usedZones.has(d.zoneId)) issues.push(`decorations: only one decoration per zone (${z.label})`);
    usedZones.add(d.zoneId);
    if (d.widthMm > z.maxWidthMm || d.heightMm > z.maxHeightMm) issues.push(`decorations: ${z.label} is limited to ${z.maxWidthMm} x ${z.maxHeightMm} mm`);
  }
  if (issues.length) throw new DesignConfigError("Invalid design", issues);
  return cfg;
}

export function defaultDesignConfig(styleId: string): DesignConfig {
  const style = getStyle(styleId) ?? CATALOGUE.hoodie;
  return {
    schemaVersion: DESIGN_SCHEMA_VERSION,
    styleId: style.id,
    variantId: style.variants[0]?.id ?? null,
    name: `Society ${style.name}`,
    colours: Object.fromEntries(style.panels.map((p) => [p.id, p.defaultHex])),
    fabric: { gsm: style.defaultGsm, composition: style.compositions[0] },
    trims: { neckLabel: "", careLabel: "", hangTag: "", notes: "" },
    decorations: [],
    sizeChart: { unit: "cm", overrides: {} },
  };
}

/** Colour of a panel with the catalogue default as fallback. */
export function panelColour(cfg: DesignConfig, panel: PanelId): string {
  const style = CATALOGUE[cfg.styleId];
  return cfg.colours[panel] ?? style.panels.find((p) => p.id === panel)?.defaultHex ?? cfg.colours.body ?? style.panels[0].defaultHex;
}
