/** Decoration methods and their indicative cost model (pence). Estimates only; the factory quote is the source of truth. */
export const METHOD_IDS = ["print", "embroidery"] as const;
export type MethodId = (typeof METHOD_IDS)[number];

export interface DecorationMethod {
  id: MethodId;
  label: string;
  note: string;
  /** One-off setup per placement (screens, digitizing). */
  setupPence: number;
  unitPence: number;
  perCm2Pence: number;
  /** Thread rather than ink: previews draw it with a stitch texture. */
  stitched?: boolean;
}

export const METHODS: Record<MethodId, DecorationMethod> = {
  print: { id: "print", label: "Printed", note: "Ink on the fabric, as on most T-shirts. Best for large or detailed artwork.", setupPence: 2500, unitPence: 45, perCm2Pence: 0.25 },
  embroidery: { id: "embroidery", stitched: true, label: "Embroidered", note: "Stitched in thread. Best for small logos and text; fine detail is simplified.", setupPence: 1500, unitPence: 90, perCm2Pence: 1.1 },
};

/** Designs saved before there were only two methods named the exact process; thread-based ones become embroidery. */
export function legacyMethod(id: unknown): MethodId {
  return id === "embroidery" || id === "flat-embroidery" || id === "3d-puff" || id === "chenille-patch" ? "embroidery" : "print";
}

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
