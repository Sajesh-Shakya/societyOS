/** Tech pack content assembled once and rendered twice: PDF (pdf-lib) and the HTML print view. */
import { CATALOGUE, designPanels, getLayout, resolveShape, type GarmentStyle } from "./catalogue";
import { nearestPantone, stockColour } from "./colour";
import { METHODS } from "./decoration";
import { panelColour, rosterGaps, rosterUnits, type DesignConfig, type RosterRow } from "./schema";
import { buildSizeChart, sizeLabel, sizesFor, type SizeChartRow } from "./sizing";

export interface TechPackArtworkRef { filename: string; url: string; sha256: string; bytes: number; mime: string }

export interface TechPack {
  style: GarmentStyle;
  config: DesignConfig;
  header: { /** Path of the web tech pack for this exact version. */ webPath: string; styleRef: string; designName: string; styleName: string; variant: string; version: number; date: string; hsNote: string };
  colours: { panel: string; kind: string; hex: string; pantone: string }[];
  bom: { item: string; spec: string }[];
  decorations: { zone: string; placement: string; what: string; method: string; sizeMm: string; maxMm: string; colour: string; artwork: TechPackArtworkRef | null }[];
  /** Team sheet: one line per person, printed name and number only. */
  roster: RosterRow[];
  rosterNote: string;
  sizeColumns: string[];
  sizeChart: SizeChartRow[];
  checklist: string[];
}

export const LABEL_REMINDER = "UK sale: every garment needs a sewn-in label in English stating fibre composition by percentage (Textile Products (Labelling and Fibre Composition) Regulations 2012).";

export const EXPORT_CHECKLIST = [
  "Individually polybagged with size sticker; cartons max 20 kg, marked with PO ref, style, size split and carton number",
  "English fibre composition + care label sewn in; country of origin 'Made in Pakistan'",
  "Pre-dispatch QC photos/video of measurements, decoration and packed cartons uploaded before balance payment",
  "Commercial invoice + packing list showing HS code, unit value, incoterm (FOB or DDP) and PO ref",
  "UK DCTS proof of origin: origin declaration on the commercial invoice (valid 2 years) OR an unstamped GSP Form A, with serial / invoice ref. The EU REX system is not used for UK imports",
  "Importer of record: the UK platform (merchant of record), GB EORI quoted on the invoice",
  "Tracking number and carrier entered in the supplier portal on dispatch",
];

export function buildTechPack(config: DesignConfig, meta: { slug: string; version: number; createdAt: string }, artwork: Record<string, TechPackArtworkRef>): TechPack {
  const style = CATALOGUE[config.styleId];
  const shape = resolveShape(style, config.variantId, config.layoutId);
  const layout = getLayout(style, config.layoutId);
  const variant = style.variants.find((v) => v.id === config.variantId)?.label ?? "";
  const colours = designPanels(style, config.layoutId).map((p) => {
    const hex = panelColour(config, p.id);
    const stock = stockColour(hex);
    return { panel: p.label, kind: p.kind, hex, pantone: `${stock ? `${stock.code} ${stock.name}, ` : ""}approx. Pantone ${nearestPantone(hex).name}` };
  });
  const bom: TechPack["bom"] = [
    { item: "Main fabric", spec: `${config.fabric.composition}${config.fabric.gsm ? `, ${config.fabric.gsm} GSM` : ""}` },
    ...colours.map((c) => ({ item: `${c.panel} colour`, spec: `${c.hex} (${c.pantone}), match to lab dip` })),
  ];
  if (layout && layout.id !== "solid") bom.push({ item: "Panel layout", spec: `${layout.label}: cut-and-sew panels as drawn on the flat sketches (band positions in mm below HPS at size M)` });
  if (shape.kind === "top") {
    if (shape.opening !== "none") bom.push({ item: "Front closure", spec: shape.opening === "quarter" ? "Quarter zip, approx. 25 cm, metal or moulded puller" : variant === "Windbreaker" ? "Full-length zip" : "Full-length snap buttons / zip" });
    if (shape.neck === "hood") bom.push({ item: "Hood", spec: "Double-layer hood, flat drawcord with metal tips, eyelets" });
    if (shape.hem === "rib" || shape.cuffs === "rib") bom.push({ item: "Rib", spec: "1x1 rib with elastane at cuffs and hem, colour as above" });
    if (shape.pocket !== "none") bom.push({ item: "Pocket", spec: shape.pocket === "kangaroo" ? "Kangaroo pouch pocket" : "Two welt hand pockets" });
  }
  bom.push(
    { item: "Neck label", spec: config.trims.neckLabel || "Woven size label only (no brand label specified)" },
    { item: "Care label", spec: config.trims.careLabel || "English fibre composition + wash care, side seam" },
    { item: "Hang tag", spec: config.trims.hangTag || "None" },
  );
  if (config.trims.notes) bom.push({ item: "Notes", spec: config.trims.notes });

  const decorations = config.decorations.map((d) => {
    const zone = style.zones.find((z) => z.id === d.zoneId)!;
    return {
      zone: zone.label,
      placement: `${zone.placement}${d.offsetXMm || d.offsetYMm ? `. Moved ${Math.abs(d.offsetXMm)} mm ${d.offsetXMm < 0 ? "left" : "right"} and ${Math.abs(d.offsetYMm)} mm ${d.offsetYMm < 0 ? "up" : "down"} from that position as viewed` : ""}${d.rotationDeg ? `. Rotated ${Math.abs(d.rotationDeg)} degrees ${d.rotationDeg > 0 ? "clockwise" : "anticlockwise"} as viewed` : ""}`,
      what: d.kind !== "text" ? "Logo (original file below)"
        : d.personalise === "none" ? `Text "${d.text}" (${d.font} font)` : `Individual ${d.personalise} per garment, ${config.roster.length ? "see team sheet" : "list to follow with the order, do not print the sample"} (${d.font} font, sample "${d.text}")`,
      method: METHODS[d.method].label,
      sizeMm: `${d.widthMm} x ${d.heightMm} mm`,
      maxMm: `${zone.maxWidthMm} x ${zone.maxHeightMm} mm`,
      colour: d.kind === "text" ? `${d.colour} (approx. Pantone ${nearestPantone(d.colour).name})` : "As artwork",
      artwork: d.artworkId ? artwork[d.artworkId] ?? null : null,
    };
  });

  return {
    style,
    config,
    header: {
      webPath: `/merch/d/${meta.slug}/techpack?v=${meta.version}`,
      styleRef: `MS-${style.id.toUpperCase()}-${meta.slug.toUpperCase()}`,
      designName: config.name,
      styleName: style.name,
      variant,
      version: meta.version,
      date: meta.createdAt.slice(0, 10),
      hsNote: `HS chapter ${style.hsChapter} (indicative only, confirm the full commodity code with a customs broker)`,
    },
    colours,
    bom,
    decorations,
    roster: config.roster,
    rosterNote: config.roster.length ? `${config.roster.length} lines, ${rosterUnits(config)} garments. Names and numbers exactly as typed, including capitals.${rosterGaps(config) ? ` WARNING: ${rosterGaps(config)} lines have a blank name or number for a personalised position. Confirm with the buyer before production; do not print the sample text.` : ""}` : "",
    sizeColumns: sizesFor(style).map((s) => sizeLabel(style, s)),
    sizeChart: buildSizeChart(style, config.sizeChart.overrides, config.variantId),
    checklist: EXPORT_CHECKLIST,
  };
}
