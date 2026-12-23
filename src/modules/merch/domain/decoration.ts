/** Decoration methods and their indicative cost model (pence). Estimates only; the factory quote is the source of truth. */
export const METHOD_IDS = ["flat-embroidery", "3d-puff", "screen-print", "puff-print", "dtf", "sublimation", "chenille-patch"] as const;
export type MethodId = (typeof METHOD_IDS)[number];

export interface DecorationMethod {
  id: MethodId;
  label: string;
  note: string;
  /** One-off setup per placement (digitizing, screens, patch tooling). */
  setupPence: number;
  unitPence: number;
  perCm2Pence: number;
  /** Thread rather than ink: previews draw it with a stitch texture. */
  stitched?: boolean;
}

export const METHODS: Record<MethodId, DecorationMethod> = {
  "flat-embroidery": { id: "flat-embroidery", stitched: true, label: "Flat embroidery", note: "Up to ~12 thread colours. Needs a digitized DST file.", setupPence: 1500, unitPence: 90, perCm2Pence: 1.1 },
  "3d-puff": { id: "3d-puff", stitched: true, label: "3D puff embroidery", note: "Raised foam embroidery. Bold shapes only, min 5 mm stroke.", setupPence: 2000, unitPence: 140, perCm2Pence: 1.6 },
  "screen-print": { id: "screen-print", label: "Screen print", note: "Best value for large solid artwork. One screen per colour.", setupPence: 2500, unitPence: 45, perCm2Pence: 0.25 },
  "puff-print": { id: "puff-print", label: "Puff print", note: "Raised ink. Avoid fine detail.", setupPence: 2500, unitPence: 70, perCm2Pence: 0.4 },
  dtf: { id: "dtf", label: "DTF transfer", note: "Full colour, no setup. Good for photos and gradients.", setupPence: 0, unitPence: 80, perCm2Pence: 0.5 },
  sublimation: { id: "sublimation", label: "Sublimation", note: "Polyester fabrics only, light base colours.", setupPence: 0, unitPence: 150, perCm2Pence: 0.2 },
  "chenille-patch": { id: "chenille-patch", stitched: true, label: "Chenille patch", note: "Varsity letter patch with felt backing, sewn on.", setupPence: 3000, unitPence: 320, perCm2Pence: 2.2 },
};

/** Extra factory cost per garment for setting an individual name or number instead of a repeat. */
export const PERSONALISE_UNIT_PENCE = 120;

export interface DecorationCostInput { method: MethodId; widthMm: number; heightMm: number; personalise?: string }

/** Indicative cost of one decoration per garment at a given order quantity, pence (setup amortised over qty). */
export function decorationUnitCostPence(d: DecorationCostInput, qty: number): number {
  const m = METHODS[d.method];
  const areaCm2 = (d.widthMm * d.heightMm) / 100;
  const q = Math.max(1, Math.floor(qty));
  const personal = d.personalise && d.personalise !== "none" ? PERSONALISE_UNIT_PENCE : 0;
  return Math.round(m.unitPence + m.perCm2Pence * areaCm2 + m.setupPence / q + personal);
}

export function decorationsUnitCostPence(decorations: DecorationCostInput[], qty: number): number {
  return decorations.reduce((sum, d) => sum + decorationUnitCostPence(d, qty), 0);
}
