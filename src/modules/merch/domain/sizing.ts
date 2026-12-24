import { SIZES, isOneSize, resolveShape, type GarmentStyle, type Size } from "./catalogue";

export type SizeOverrides = Record<string, Partial<Record<Size, number>>>;

export interface SizeChartRow { key: string; label: string; toleranceCm: number; values: Partial<Record<Size, number>> }

/** One-size styles (beanie) use the M column only. */
export function sizesFor(style: GarmentStyle): Size[] {
  return isOneSize(style) ? ["M"] : [...SIZES];
}

export function sizeLabel(style: GarmentStyle, size: Size): string {
  return isOneSize(style) ? "One size" : size;
}

/** Graded chart in cm: base size M plus grade steps, with any edited cells applied on top. */
/** A fit variant (e.g. boxy) moves the base measurements by the same amount it moves the garment shape. */
function variantOffsetCm(style: GarmentStyle, variantId: string | null | undefined, key: string): number {
  const v = resolveShape(style, variantId);
  if (v.kind !== "top" || style.shape.kind !== "top") return 0;
  const mm = (a: number, b: number) => (a - b) / 10;
  const chest = mm(v.chestMm, style.shape.chestMm);
  if (key === "chest" || key === "hem") return chest;
  if (key === "shoulder") return Math.round(chest * 0.86 * 10) / 10;
  if (key === "length") return mm(v.lengthMm, style.shape.lengthMm);
  if (key === "sleeve") return mm(v.sleeveMm, style.shape.sleeveMm);
  return 0;
}

export function buildSizeChart(style: GarmentStyle, overrides: SizeOverrides = {}, variantId?: string | null): SizeChartRow[] {
  const sizes = sizesFor(style);
  const mid = SIZES.indexOf("M");
  return style.measures.map((m) => {
    const values: Partial<Record<Size, number>> = {};
    for (const s of sizes) {
      const graded = Math.round((m.baseCm + variantOffsetCm(style, variantId, m.key) + (SIZES.indexOf(s) - mid) * m.gradeCm) * 10) / 10;
      values[s] = overrides[m.key]?.[s] ?? graded;
    }
    return { key: m.key, label: m.label, toleranceCm: m.toleranceCm, values };
  });
}

export const cmToIn = (cm: number) => Math.round((cm / 2.54) * 10) / 10;
export const inToCm = (inches: number) => Math.round(inches * 2.54 * 10) / 10;

export function formatMeasure(cm: number, unit: "cm" | "in"): string {
  const v = unit === "cm" ? Math.round(cm * 10) / 10 : cmToIn(cm);
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

/**
 * UK unisex size guide: the chest each size is cut to fit, in inches. These are the bands UK blank
 * garment suppliers (Fruit of the Loom, Gildan) publish for adult unisex tops.
 */
export const UK_SIZE_GUIDE: Record<Size, { chestIn: [number, number] }> = {
  XS: { chestIn: [32, 34] },
  S: { chestIn: [35, 37] },
  M: { chestIn: [38, 40] },
  L: { chestIn: [41, 43] },
  XL: { chestIn: [44, 46] },
  XXL: { chestIn: [47, 49] },
};
