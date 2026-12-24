/**
 * Data-driven garment catalogue. Everything the studio, the 2D flats, the 3D meshes, the tech pack
 * and the pricing engine know about a style comes from here, so adding a style is a data change.
 * All dimensions are millimetres, all money is integer pence (GBP).
 */
export const SIZES = ["XS", "S", "M", "L", "XL", "XXL"] as const;
export type Size = (typeof SIZES)[number];

export const STYLE_IDS = ["jacket", "hoodie", "quarter-zip", "retro-quarter-zip", "t-shirt", "crewneck", "beanie"] as const;
export type StyleId = (typeof STYLE_IDS)[number];

export const PANEL_IDS = ["body", "sleeves", "yoke", "collar", "hood", "rib", "piping", "zip", "drawcord", "pocket", "cuff", "stripe", "stripe2", "side"] as const;
export type PanelId = (typeof PANEL_IDS)[number];

export const ZONE_IDS = ["left-chest", "right-chest", "centre-chest", "full-back", "left-sleeve", "right-sleeve", "hood-collar", "beanie-cuff"] as const;
export type ZoneId = (typeof ZONE_IDS)[number];

export type ViewId = "front" | "back" | "left" | "right" | "collar";

export interface PanelSlot {
  id: PanelId;
  label: string;
  kind: "fabric" | "trim";
  defaultHex: string;
}

export interface PlacementZone {
  id: ZoneId;
  label: string;
  view: ViewId;
  maxWidthMm: number;
  maxHeightMm: number;
  /** Human placement instruction printed on the tech pack. */
  placement: string;
  /** How far artwork may leave the standard print area and still sit on the same panel, mm as viewed. */
  roam: Roam;
}
export interface Roam { left: number; right: number; up: number; down: number }

export interface PriceTier {
  minQty: number;
  /** Indicative ex-factory blank cost per piece (before decoration), pence. */
  factoryUnitPence: number;
  /** Suggested buyer price per piece including a typical one-zone decoration, pence. */
  retailPence: number;
}

export interface TopShape {
  kind: "top";
  /** Flat chest width pit-to-pit for size M. */
  chestMm: number;
  lengthMm: number;
  sleeveMm: number;
  /** How the sleeve joins the body: set-in = seam on the shoulder point; drop = seam hangs past it on the upper arm. Defaults to set-in. */
  shoulder?: "set-in" | "drop";
  neck: "crew" | "hood" | "stand" | "rib-collar" | "snap-collar";
  opening: "none" | "quarter" | "full";
  hem: "rib" | "plain" | "elastic";
  cuffs: "rib" | "plain" | "elastic";
  pocket: "none" | "kangaroo" | "welt";
  colourBlock: boolean;
}
export interface BeanieShape {
  kind: "beanie";
  widthMm: number;
  heightMm: number;
  cuffMm: number;
}
export type GarmentShape = TopShape | BeanieShape;

export interface GarmentVariant {
  id: string;
  label: string;
  shape: Partial<TopShape>;
}

export interface MeasurePoint {
  key: string;
  label: string;
  /** Size M value in cm. */
  baseCm: number;
  /** Grade step per size in cm. */
  gradeCm: number;
  toleranceCm: number;
}

export interface GarmentStyle {
  id: StyleId;
  name: string;
  blurb: string;
  /** HS chapter hint only (61 knitted, 62 woven). Never a customs classification. */
  hsChapter: "61" | "62";
  variants: GarmentVariant[];
  panels: PanelSlot[];
  gsmOptions: number[];
  defaultGsm: number;
  compositions: string[];
  zones: PlacementZone[];
  moq: { min: number; default: number; max: number };
  priceTiers: PriceTier[];
  /** Drop a CLO 3D / Blender export here later; null means "use the procedural mesh". */
  glb: { url: string | null; note: string };
  shape: GarmentShape;
  measures: MeasurePoint[];
}

const NO_ROAM: Roam = { left: 0, right: 0, up: 0, down: 0 };
/** Kept clear of the neck, side seams, hem and front pocket, so moved artwork stays on printable fabric. */
const ROAM: Partial<Record<ZoneId, Roam>> = {
  "left-chest": { left: 245, right: 55, up: 50, down: 180 },
  "right-chest": { left: 55, right: 245, up: 50, down: 180 },
  "centre-chest": { left: 60, right: 60, up: 100, down: 30 },
  "full-back": { left: 50, right: 50, up: 30, down: 120 },
  "left-sleeve": { left: 10, right: 10, up: 60, down: 120 },
  "right-sleeve": { left: 10, right: 10, up: 60, down: 120 },
  "hood-collar": { left: 20, right: 20, up: 8, down: 8 },
  "beanie-cuff": { left: 40, right: 40, up: 8, down: 8 },
};
const zone = (id: ZoneId, label: string, view: ViewId, w: number, h: number, placement: string): PlacementZone => ({
  id, label, view, maxWidthMm: w, maxHeightMm: h, placement, roam: ROAM[id] ?? NO_ROAM,
});

const TOP_ZONES = (hoodLabel: string, hoodW = 120, hoodH = 60): PlacementZone[] => [
  zone("left-chest", "Left chest", "front", 100, 100, "Wearer's left chest, centre 190 mm below HPS and 95 mm from centre front"),
  zone("right-chest", "Right chest", "front", 100, 100, "Wearer's right chest, centre 190 mm below HPS and 95 mm from centre front"),
  zone("centre-chest", "Centre chest", "front", 280, 200, "Centred on centre front, top edge 110 mm below front neck seam"),
  zone("full-back", "Full back", "back", 320, 380, "Centred on centre back, top edge 90 mm below back neck seam"),
  zone("left-sleeve", "Left sleeve", "left", 90, 300, "Wearer's left sleeve, centred on the outer arm, top edge 120 mm below shoulder seam"),
  zone("right-sleeve", "Right sleeve", "right", 90, 300, "Wearer's right sleeve, centred on the outer arm, top edge 120 mm below shoulder seam"),
  zone("hood-collar", hoodLabel, "collar", hoodW, hoodH, hoodLabel.startsWith("Hood") ? "Centred on the hood back panel, 60 mm above the neck seam" : "Centred on centre back, directly below the collar seam"),
];

const tiers = (rows: [number, number, number][]): PriceTier[] => rows.map(([minQty, factoryUnitPence, retailPence]) => ({ minQty, factoryUnitPence, retailPence }));

const topMeasures = (chest: number, length: number, sleeve: number, extra: MeasurePoint[] = []): MeasurePoint[] => [
  { key: "chest", label: "Chest width (pit to pit)", baseCm: chest, gradeCm: 2.5, toleranceCm: 1 },
  { key: "length", label: "Body length (HPS to hem)", baseCm: length, gradeCm: 2, toleranceCm: 1 },
  { key: "shoulder", label: "Shoulder width", baseCm: Math.round(chest * 0.86), gradeCm: 1.5, toleranceCm: 1 },
  { key: "sleeve", label: "Sleeve length (shoulder to cuff)", baseCm: sleeve, gradeCm: 1.5, toleranceCm: 1 },
  { key: "hem", label: "Hem width (relaxed)", baseCm: Math.round(chest * 0.9), gradeCm: 2.5, toleranceCm: 1 },
  ...extra,
];

const FABRIC = (hex: string): PanelSlot => ({ id: "body", label: "Body", kind: "fabric", defaultHex: hex });
const p = (id: PanelId, label: string, kind: PanelSlot["kind"], defaultHex: string): PanelSlot => ({ id, label, kind, defaultHex });
const GLB_NOTE = "Optional: export a .glb from CLO 3D or Blender with one material per panel id and set this URL.";

export const CATALOGUE: Record<StyleId, GarmentStyle> = {
  jacket: {
    id: "jacket",
    name: "Jacket",
    blurb: "Varsity, coach or windbreaker. The committee classic.",
    hsChapter: "62",
    variants: [
      { id: "varsity", label: "Varsity", shape: { neck: "rib-collar", hem: "rib", cuffs: "rib", pocket: "welt" } },
      { id: "coach", label: "Coach", shape: { neck: "snap-collar", hem: "elastic", cuffs: "elastic", pocket: "welt" } },
      { id: "windbreaker", label: "Windbreaker", shape: { neck: "stand", hem: "elastic", cuffs: "elastic", pocket: "welt" } },
    ],
    panels: [
      FABRIC("#13294B"),
      p("sleeves", "Sleeves", "fabric", "#F4F5F0"),
      p("collar", "Collar", "fabric", "#13294B"),
      p("rib", "Rib (cuffs & hem)", "trim", "#13294B"),
      p("piping", "Rib stripe / piping", "trim", "#F4F5F0"),
      p("zip", "Front closure (snaps / zip)", "trim", "#F4F5F0"),
      p("pocket", "Pocket welts", "trim", "#F4F5F0"),
    ],
    gsmOptions: [180, 240, 320, 420],
    defaultGsm: 320,
    compositions: ["80% wool / 20% polyamide melton body, PU sleeves", "100% polyester satin, quilted lining", "100% nylon taslan, mesh lining"],
    // A full-length opening splits the front: a chest logo stays on its own half, 10 mm clear of the closure.
    zones: TOP_ZONES("Collar / back neck", 100, 50).map((z) => (z.id === "left-chest" ? { ...z, roam: { ...z.roam, left: 35 } } : z.id === "right-chest" ? { ...z, roam: { ...z.roam, right: 35 } } : z)),
    moq: { min: 20, default: 25, max: 50 },
    priceTiers: tiers([[20, 1650, 4200], [30, 1500, 3900], [50, 1350, 3600]]),
    glb: { url: null, note: GLB_NOTE },
    shape: { kind: "top", chestMm: 580, lengthMm: 680, sleeveMm: 640, neck: "rib-collar", opening: "full", hem: "rib", cuffs: "rib", pocket: "welt", colourBlock: false },
    measures: topMeasures(58, 68, 64),
  },
  hoodie: {
    id: "hoodie",
    name: "Hoodie",
    blurb: "Heavyweight pullover with a double-lined hood and kangaroo pocket.",
    hsChapter: "61",
    variants: [],
    panels: [
      FABRIC("#18332F"),
      p("sleeves", "Sleeves", "fabric", "#18332F"),
      p("hood", "Hood", "fabric", "#18332F"),
      p("pocket", "Kangaroo pocket", "fabric", "#18332F"),
      p("rib", "Rib (cuffs & hem)", "trim", "#18332F"),
      p("drawcord", "Drawcord", "trim", "#F4F5F0"),
    ],
    gsmOptions: [320, 380, 450, 500],
    defaultGsm: 450,
    compositions: ["100% cotton brushed fleece", "80% cotton / 20% polyester brushed fleece", "100% cotton loopback French terry"],
    zones: TOP_ZONES("Hood"),
    moq: { min: 20, default: 25, max: 50 },
    priceTiers: tiers([[20, 1050, 3200], [30, 950, 3000], [50, 850, 2800]]),
    glb: { url: null, note: GLB_NOTE },
    shape: { kind: "top", chestMm: 590, lengthMm: 700, sleeveMm: 630, shoulder: "drop", neck: "hood", opening: "none", hem: "rib", cuffs: "rib", pocket: "kangaroo", colourBlock: false },
    measures: topMeasures(59, 70, 63, [{ key: "hood", label: "Hood height", baseCm: 36, gradeCm: 0.5, toleranceCm: 1 }]),
  },
  "quarter-zip": {
    id: "quarter-zip",
    name: "Quarter Zip",
    blurb: "Stand collar, quarter zip. Smart enough for the careers fair.",
    hsChapter: "61",
    variants: [],
    panels: [
      FABRIC("#0C2340"),
      p("sleeves", "Sleeves", "fabric", "#0C2340"),
      p("collar", "Collar", "fabric", "#0C2340"),
      p("rib", "Rib (cuffs & hem)", "trim", "#0C2340"),
      p("zip", "Zip tape & puller", "trim", "#D9D9D6"),
    ],
    gsmOptions: [280, 320, 380],
    defaultGsm: 320,
    compositions: ["100% cotton French terry", "80% cotton / 20% polyester fleece", "100% polyester micro-fleece"],
    zones: TOP_ZONES("Collar / back neck", 100, 50),
    moq: { min: 20, default: 25, max: 50 },
    priceTiers: tiers([[20, 1100, 3300], [30, 1000, 3100], [50, 900, 2900]]),
    glb: { url: null, note: GLB_NOTE },
    shape: { kind: "top", chestMm: 570, lengthMm: 690, sleeveMm: 630, neck: "stand", opening: "quarter", hem: "rib", cuffs: "rib", pocket: "none", colourBlock: false },
    measures: topMeasures(57, 69, 63, [{ key: "zip", label: "Zip length", baseCm: 25, gradeCm: 0, toleranceCm: 0.5 }]),
  },
  "retro-quarter-zip": {
    id: "retro-quarter-zip",
    name: "Retro Quarter Zip",
    blurb: "Colour-blocked yoke, contrast collar and piping. Nineties ski-trip energy.",
    hsChapter: "61",
    variants: [],
    panels: [
      FABRIC("#F1E6B2"),
      p("yoke", "Yoke panel", "fabric", "#046A38"),
      p("sleeves", "Sleeves", "fabric", "#046A38"),
      p("collar", "Contrast collar", "fabric", "#862633"),
      p("piping", "Piping", "trim", "#862633"),
      p("rib", "Rib (cuffs & hem)", "trim", "#046A38"),
      p("zip", "Zip tape & puller", "trim", "#F1E6B2"),
    ],
    gsmOptions: [280, 320, 380],
    defaultGsm: 320,
    compositions: ["100% polyester polar fleece", "100% cotton French terry", "80% cotton / 20% polyester fleece"],
    zones: TOP_ZONES("Collar / back neck", 100, 50),
    moq: { min: 25, default: 30, max: 50 },
    priceTiers: tiers([[25, 1250, 3600], [35, 1150, 3400], [50, 1050, 3200]]),
    glb: { url: null, note: GLB_NOTE },
    shape: { kind: "top", chestMm: 590, lengthMm: 680, sleeveMm: 630, neck: "stand", opening: "quarter", hem: "rib", cuffs: "rib", pocket: "none", colourBlock: true },
    measures: topMeasures(59, 68, 63, [{ key: "zip", label: "Zip length", baseCm: 25, gradeCm: 0, toleranceCm: 0.5 }]),
  },
  "t-shirt": {
    id: "t-shirt",
    name: "T-Shirt",
    blurb: "Regular or boxy fit, ringspun cotton.",
    hsChapter: "61",
    variants: [
      { id: "regular", label: "Regular fit", shape: {} },
      { id: "boxy", label: "Boxy fit", shape: { chestMm: 600, lengthMm: 670, sleeveMm: 240 } },
    ],
    panels: [
      FABRIC("#F4F5F0"),
      p("sleeves", "Sleeves", "fabric", "#F4F5F0"),
      p("collar", "Neck rib", "trim", "#F4F5F0"),
    ],
    gsmOptions: [160, 180, 220, 260],
    defaultGsm: 220,
    compositions: ["100% ringspun combed cotton single jersey", "100% organic cotton single jersey", "60% cotton / 40% polyester jersey"],
    zones: TOP_ZONES("Back neck", 80, 40).map((z) => (z.id.endsWith("sleeve") ? { ...z, maxHeightMm: 90, roam: { left: 10, right: 10, up: 30, down: 0 }, placement: z.placement.replace("top edge 120 mm below shoulder seam", "bottom edge 25 mm above sleeve hem") } : z)),
    moq: { min: 20, default: 30, max: 50 },
    priceTiers: tiers([[20, 420, 1600], [30, 380, 1500], [50, 340, 1400]]),
    glb: { url: null, note: GLB_NOTE },
    shape: { kind: "top", chestMm: 540, lengthMm: 720, sleeveMm: 220, neck: "crew", opening: "none", hem: "plain", cuffs: "plain", pocket: "none", colourBlock: false },
    measures: topMeasures(54, 72, 22),
  },
  crewneck: {
    id: "crewneck",
    name: "Sweater / Crewneck",
    blurb: "Midweight crew with rib collar, cuffs and hem.",
    hsChapter: "61",
    variants: [],
    panels: [
      FABRIC("#75787B"),
      p("sleeves", "Sleeves", "fabric", "#75787B"),
      p("collar", "Neck rib", "trim", "#75787B"),
      p("rib", "Rib (cuffs & hem)", "trim", "#75787B"),
    ],
    gsmOptions: [280, 320, 380, 450],
    defaultGsm: 380,
    compositions: ["100% cotton brushed fleece", "80% cotton / 20% polyester brushed fleece", "100% cotton loopback French terry"],
    zones: TOP_ZONES("Back neck", 80, 40),
    moq: { min: 20, default: 25, max: 50 },
    priceTiers: tiers([[20, 880, 2800], [30, 800, 2600], [50, 720, 2400]]),
    glb: { url: null, note: GLB_NOTE },
    shape: { kind: "top", chestMm: 580, lengthMm: 690, sleeveMm: 620, neck: "crew", opening: "none", hem: "rib", cuffs: "rib", pocket: "none", colourBlock: false },
    measures: topMeasures(58, 69, 62),
  },
  beanie: {
    id: "beanie",
    name: "Beanie",
    blurb: "Ribbed-knit beanie with a turn-up cuff.",
    hsChapter: "61",
    variants: [],
    panels: [
      FABRIC("#13294B"),
      p("cuff", "Ribbed cuff", "fabric", "#13294B"),
    ],
    gsmOptions: [0],
    defaultGsm: 0,
    compositions: ["100% acrylic 2x2 rib knit, 7 gauge", "50% wool / 50% acrylic rib knit", "100% recycled polyester rib knit"],
    zones: [zone("beanie-cuff", "Beanie cuff", "front", 100, 50, "Centred on the front of the turn-up cuff")],
    moq: { min: 30, default: 40, max: 50 },
    priceTiers: tiers([[30, 260, 1200], [40, 240, 1100], [50, 220, 1000]]),
    glb: { url: null, note: GLB_NOTE },
    shape: { kind: "beanie", widthMm: 210, heightMm: 230, cuffMm: 75 },
    measures: [
      { key: "width", label: "Width (flat, relaxed)", baseCm: 21, gradeCm: 0, toleranceCm: 1 },
      { key: "height", label: "Height (cuff folded)", baseCm: 23, gradeCm: 0, toleranceCm: 1 },
      { key: "cuff", label: "Cuff depth", baseCm: 7.5, gradeCm: 0, toleranceCm: 0.5 },
    ],
  },
};

export const STYLES: GarmentStyle[] = STYLE_IDS.map((id) => CATALOGUE[id]);

export function getStyle(id: string): GarmentStyle | null {
  return (STYLE_IDS as readonly string[]).includes(id) ? CATALOGUE[id as StyleId] : null;
}

/** Shape for a style with the chosen variant's overrides applied. */
export function resolveShape(style: GarmentStyle, variantId?: string | null, layoutId?: string | null): GarmentShape {
  if (style.shape.kind !== "top") return style.shape;
  const variant = style.variants.find((v) => v.id === variantId) ?? style.variants[0];
  const layout = getLayout(style, layoutId);
  return { ...style.shape, ...variant?.shape, ...(layout ? { colourBlock: layout.yoke } : {}) };
}

/**
 * Panel layouts: pre-drawn colour-block patterns a designer picks before recolouring each panel.
 * Band positions are mm below the high point shoulder at size M; a sleeve band starts where the
 * body band of the same position meets the armhole seam, so a hoop reads as one line across chest and arms.
 */
export interface LayoutBand { panel: PanelId; y0: number; y1: number; on: "body" | "sleeves" | "both" }
export interface GarmentLayout {
  id: string;
  label: string;
  yoke: boolean;
  bands: LayoutBand[];
  /** Contrast side panels from underarm to hem. */
  sides: boolean;
}

const band = (panel: PanelId, y0: number, y1: number, on: LayoutBand["on"] = "both"): LayoutBand => ({ panel, y0, y1, on });
const LAYOUTS: GarmentLayout[] = [
  { id: "solid", label: "Solid", yoke: false, bands: [], sides: false },
  { id: "yoke", label: "Contrast yoke", yoke: true, bands: [], sides: false },
  { id: "chest-band", label: "Chest band", yoke: false, bands: [band("stripe", 215, 305)], sides: false },
  { id: "framed-band", label: "Framed band", yoke: false, bands: [band("stripe2", 203, 317), band("stripe", 215, 305)], sides: false },
  { id: "hoops", label: "Hoops", yoke: false, bands: [band("stripe", 185, 235), band("stripe", 295, 345), band("stripe", 405, 455)], sides: false },
  { id: "twin-stripe", label: "Twin stripe", yoke: false, bands: [band("stripe", 225, 250), band("stripe2", 265, 290)], sides: false },
  { id: "yoke-band", label: "Yoke & band", yoke: true, bands: [band("stripe", 232, 272)], sides: false },
  { id: "arm-bands", label: "Arm bands", yoke: false, bands: [band("stripe", 250, 285, "sleeves"), band("stripe", 305, 340, "sleeves")], sides: false },
  { id: "side-panels", label: "Side panels", yoke: false, bands: [], sides: true },
  { id: "side-band", label: "Side panels & band", yoke: false, bands: [band("stripe", 215, 275, "body")], sides: true },
];
const LAYOUT_STYLES: Partial<Record<StyleId, string>> = { hoodie: "solid", "quarter-zip": "solid", "retro-quarter-zip": "yoke" };
const LAYOUT_PANELS: PanelSlot[] = [
  { id: "yoke", label: "Yoke panel", kind: "fabric", defaultHex: "#F4F5F0" },
  { id: "piping", label: "Piping", kind: "trim", defaultHex: "#FFB81C" },
  { id: "stripe", label: "Band", kind: "fabric", defaultHex: "#F4F5F0" },
  { id: "stripe2", label: "Second band", kind: "fabric", defaultHex: "#FFB81C" },
  { id: "side", label: "Side panels", kind: "fabric", defaultHex: "#F4F5F0" },
];

export function layoutsFor(style: GarmentStyle): GarmentLayout[] {
  return LAYOUT_STYLES[style.id] ? LAYOUTS : [];
}
export function defaultLayoutId(style: GarmentStyle): string {
  return LAYOUT_STYLES[style.id] ?? "solid";
}
export function getLayout(style: GarmentStyle, layoutId?: string | null): GarmentLayout | null {
  const all = layoutsFor(style);
  return all.find((l) => l.id === layoutId) ?? all.find((l) => l.id === defaultLayoutId(style)) ?? null;
}

/** Every panel a style can ever have, across all its layouts. */
export function allPanels(style: GarmentStyle): PanelSlot[] {
  if (!layoutsFor(style).length) return style.panels;
  return [...style.panels, ...LAYOUT_PANELS.filter((p) => !style.panels.some((x) => x.id === p.id))];
}
/** Panels the chosen layout actually shows, in picker order. */
export function designPanels(style: GarmentStyle, layoutId?: string | null): PanelSlot[] {
  const layout = getLayout(style, layoutId);
  if (!layout) return style.panels;
  const used = new Set<PanelId>(layout.bands.map((b) => b.panel));
  if (layout.yoke) { used.add("yoke"); used.add("piping"); }
  if (layout.sides) used.add("side");
  const optional = new Set(LAYOUT_PANELS.map((p) => p.id));
  return allPanels(style).filter((p) => !optional.has(p.id) || used.has(p.id));
}

export function isOneSize(style: GarmentStyle): boolean {
  return style.shape.kind === "beanie";
}
