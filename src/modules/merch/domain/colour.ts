/** Curated palettes plus a nearest-Pantone approximation. Pantone values are screen approximations only. */
export interface Palette { id: string; name: string; colours: { name: string; hex: string }[] }
export interface StockColour { code: string; name: string; hex: string }

export const PALETTES: Palette[] = [
  { id: "varsity", name: "Varsity classics", colours: [
    { name: "Navy", hex: "#13294B" }, { name: "Bottle green", hex: "#154734" }, { name: "Maroon", hex: "#862633" },
    { name: "Scarlet", hex: "#C8102E" }, { name: "Royal", hex: "#0033A0" }, { name: "Gold", hex: "#FFB81C" },
    { name: "Cream", hex: "#F1E6B2" }, { name: "Off white", hex: "#F4F5F0" }, { name: "Black", hex: "#2D2926" },
  ] },
  { id: "sport", name: "Sport & club", colours: [
    { name: "Sky", hex: "#00B5E2" }, { name: "Teal", hex: "#009CA6" }, { name: "Kelly green", hex: "#00843D" },
    { name: "Orange", hex: "#FE5000" }, { name: "Yellow", hex: "#FFCD00" }, { name: "Purple", hex: "#582C83" },
    { name: "Pink", hex: "#DA1884" }, { name: "Cool grey", hex: "#B1B3B3" }, { name: "Charcoal", hex: "#53565A" },
  ] },
  { id: "muted", name: "Muted & retro", colours: [
    { name: "Forest", hex: "#18332F" }, { name: "Slate", hex: "#253746" }, { name: "Stone", hex: "#CEB888" },
    { name: "Sand", hex: "#DDCBA4" }, { name: "Burgundy", hex: "#651D32" }, { name: "Chocolate", hex: "#4F2C1D" },
    { name: "Blush", hex: "#F5B6CD" }, { name: "Heather grey", hex: "#75787B" }, { name: "Midnight", hex: "#041E42" },
  ] },
  { id: "bright", name: "Brights & white", colours: [
    { name: "White", hex: "#FFFFFF" }, { name: "Red", hex: "#DA291C" }, { name: "Lime", hex: "#97D700" },
    { name: "Violet", hex: "#5C068C" }, { name: "Mid blue", hex: "#005EB8" },
  ] },
];

/** The palettes as one stock list. Codes are our own fabric references, quoted on the tech pack. */
export const STOCK_COLOURS: StockColour[] = PALETTES.flatMap((p) => p.colours).map((c, i) => ({ code: `MS-${String(i + 1).padStart(2, "0")}`, ...c }));

export function stockColour(hex: string): StockColour | null {
  const h = normaliseHex(hex);
  return STOCK_COLOURS.find((c) => c.hex === h) ?? null;
}

const PANTONE: [string, string][] = [
  ["Black C", "#2D2926"], ["Cool Gray 1 C", "#D9D9D6"], ["Cool Gray 5 C", "#B1B3B3"], ["Cool Gray 9 C", "#75787B"],
  ["Cool Gray 11 C", "#53565A"], ["11-0601 TCX Bright White", "#F4F5F0"], ["186 C", "#C8102E"], ["485 C", "#DA291C"],
  ["200 C", "#BA0C2F"], ["202 C", "#862633"], ["1807 C", "#A4343A"], ["7421 C", "#651D32"], ["Orange 021 C", "#FE5000"],
  ["151 C", "#FF8200"], ["1235 C", "#FFB81C"], ["116 C", "#FFCD00"], ["Yellow C", "#FEDD00"], ["7499 C", "#F1E6B2"],
  ["468 C", "#DDCBA4"], ["7502 C", "#CEB888"], ["872 C", "#85714D"], ["375 C", "#97D700"], ["361 C", "#43B02A"],
  ["348 C", "#00843D"], ["349 C", "#046A38"], ["3435 C", "#154734"], ["5467 C", "#18332F"], ["3278 C", "#009B77"],
  ["320 C", "#009CA6"], ["306 C", "#00B5E2"], ["2925 C", "#009CDE"], ["300 C", "#005EB8"], ["286 C", "#0033A0"],
  ["287 C", "#003087"], ["281 C", "#00205B"], ["282 C", "#041E42"], ["289 C", "#0C2340"], ["2767 C", "#13294B"],
  ["Blue 072 C", "#10069F"], ["2685 C", "#330072"], ["268 C", "#582C83"], ["2597 C", "#5C068C"], ["258 C", "#8C4799"],
  ["219 C", "#DA1884"], ["1895 C", "#F5B6CD"], ["189 C", "#F8A3BC"], ["4625 C", "#4F2C1D"], ["469 C", "#693F23"],
  ["7532 C", "#63513D"], ["7546 C", "#253746"], ["432 C", "#333F48"], ["7540 C", "#4B4F54"], ["877 C", "#8A8D8F"],
];

export const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function normaliseHex(input: string): string | null {
  const s = input.trim();
  const short = /^#?([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/.exec(s);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toUpperCase();
  const long = /^#?([0-9a-fA-F]{6})$/.exec(s);
  return long ? `#${long[1].toUpperCase()}` : null;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** sRGB to CIE Lab (D65), enough for a perceptual nearest-colour match. */
function toLab(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

const PANTONE_LAB = PANTONE.map(([name, hex]) => ({ name, hex, lab: toLab(hex) }));

export function nearestPantone(hex: string): { name: string; hex: string; deltaE: number } {
  const lab = toLab(normaliseHex(hex) ?? "#000000");
  let best = PANTONE_LAB[0];
  let bestD = Infinity;
  for (const c of PANTONE_LAB) {
    const d = Math.hypot(lab[0] - c.lab[0], lab[1] - c.lab[1], lab[2] - c.lab[2]);
    if (d < bestD) { best = c; bestD = d; }
  }
  return { name: best.name, hex: best.hex, deltaE: Math.round(bestD * 10) / 10 };
}

export function pantoneLabel(hex: string): string {
  const n = nearestPantone(hex);
  return `≈ Pantone ${n.name}`;
}

/** Black or white, whichever reads better on the given background. */
export function contrastInk(hex: string): string {
  const [r, g, b] = hexToRgb(normaliseHex(hex) ?? "#000000");
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#111111" : "#FFFFFF";
}
