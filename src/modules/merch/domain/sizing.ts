import { SIZES, isOneSize, type GarmentStyle, type Size } from "./catalogue";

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
export function buildSizeChart(style: GarmentStyle, overrides: SizeOverrides = {}): SizeChartRow[] {
  const sizes = sizesFor(style);
  const mid = SIZES.indexOf("M");
  return style.measures.map((m) => {
    const values: Partial<Record<Size, number>> = {};
    for (const s of sizes) {
      const graded = Math.round((m.baseCm + (SIZES.indexOf(s) - mid) * m.gradeCm) * 10) / 10;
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
