/**
 * 2D flat sketches generated from the catalogue shape data. One geometry source feeds the React SVG
 * view, the low-GPU fallback, the preview snapshots and the vector drawings in the tech pack PDF.
 * Coordinates are millimetres at size M: x = 0 on the centre line, y = 0 at the high point shoulder, y grows downwards.
 * Paths only use absolute M/L/Q/C/Z commands so pdf-lib can draw them unchanged.
 */
import { getLayout, resolveShape, type BeanieShape, type GarmentLayout, type GarmentStyle, type PanelId, type PlacementZone, type TopShape, type ZoneId } from "./catalogue";
import { clampOffset, topAligned, zoneMaxSize } from "./schema";

export type FlatView = "front" | "back" | "left" | "right";

export interface FlatPart {
  panel: PanelId;
  d: string;
  /** fill = closed panel shape, line = stroke-only detail (zip teeth, drawcords, piping, rib lines). */
  role: "fill" | "line";
  strokeWidth?: number;
}
export interface FlatZone { zone: PlacementZone; x: number; y: number; w: number; h: number }
export interface Flat {
  view: FlatView;
  parts: FlatPart[];
  zones: FlatZone[];
  bounds: { x: number; y: number; w: number; h: number };
}

type Pt = [number, number];
const r = (n: number) => Math.round(n * 10) / 10;
const poly = (pts: Pt[]) => `M ${pts.map(([x, y]) => `${r(x)},${r(y)}`).join(" L ")} Z`;
const mirror = (pts: Pt[]): Pt[] => pts.map(([x, y]) => [-x, y]);
const line = (a: Pt, b: Pt) => `M ${r(a[0])},${r(a[1])} L ${r(b[0])},${r(b[1])}`;
const fill = (panel: PanelId, d: string): FlatPart => ({ panel, d, role: "fill" });
const stroke = (panel: PanelId, d: string, strokeWidth = 4): FlatPart => ({ panel, d, role: "line", strokeWidth });

const RIB = 55;

function boundsOf(parts: FlatPart[], pad = 30): Flat["bounds"] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const part of parts) {
    const nums = part.d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
    for (let i = 0; i + 1 < nums.length; i += 2) {
      minX = Math.min(minX, nums[i]); maxX = Math.max(maxX, nums[i]);
      minY = Math.min(minY, nums[i + 1]); maxY = Math.max(maxY, nums[i + 1]);
    }
  }
  return { x: r(minX - pad), y: r(minY - pad), w: r(maxX - minX + pad * 2), h: r(maxY - minY + pad * 2) };
}

function topGeometry(s: TopShape) {
  const w = s.chestMm / 2;
  const short = s.sleeveMm < 350;
  const nw = s.neck === "hood" ? 105 : 92;
  const frontNeck = s.neck === "crew" ? 70 : s.neck === "hood" ? 80 : 60;
  const theta = ((short ? 52 : 30) * Math.PI) / 180;
  const dir: Pt = [Math.sin(theta), Math.cos(theta)];
  const perp: Pt = [-Math.cos(theta), Math.sin(theta)];
  // Same landmarks as the 3D model: the shoulder seam slopes from the neck to the shoulder point S, and the
  // armhole runs from S down to the underarm A. A drop shoulder carries S out to the chest line and deepens the armhole.
  const dropSh = s.shoulder === "drop";
  const sx = w - (dropSh ? 4 : 30);
  const S: Pt = [sx, Math.round((sx - nw) * (dropSh ? 0.31 : 0.36))];
  const A: Pt = [w, S[1] + (short ? 200 : dropSh ? 250 : 225)];
  const hasCuff = !short && s.cuffs !== "plain";
  const sleeveLen = s.sleeveMm - (hasCuff ? RIB : 0);
  const cw = short ? 185 : hasCuff ? 100 : 120;
  const T: Pt = [S[0] + dir[0] * sleeveLen, S[1] + dir[1] * sleeveLen];
  const B: Pt = [T[0] + perp[0] * cw, T[1] + perp[1] * cw];
  const hasHem = s.hem !== "plain";
  const hemTop = s.lengthMm - (hasHem ? RIB : 0);
  // Distance down the sleeve at which a body band at height y starts: where that height meets the armhole seam.
  const aA = (A[0] - S[0]) * dir[0] + (A[1] - S[1]) * dir[1];
  const sleeveT = (y: number) => (y < A[1] ? (aA * (y - S[1])) / (A[1] - S[1]) : aA + y - A[1]);
  return { w, nw, frontNeck, dir, S, A, T, B, hasCuff, hasHem, hemTop, short, sleeveT };
}

function topFrontBack(s: TopShape, view: "front" | "back", layout: GarmentLayout | null): FlatPart[] {
  const g = topGeometry(s);
  const { w, nw, S, A, T, B, dir, hemTop } = g;
  const nd = view === "front" ? g.frontNeck : 20;
  const parts: FlatPart[] = [];
  const neck = `Q 0,${r(nd * 2)} ${-nw},0 Z`;

  const sleeve: Pt[] = [S, T, B, A];
  parts.push(fill("sleeves", poly(sleeve)), fill("sleeves", poly(mirror(sleeve))));
  if (g.hasCuff) {
    const cuff: Pt[] = [T, [T[0] + dir[0] * RIB, T[1] + dir[1] * RIB], [B[0] + dir[0] * RIB + 6, B[1] + dir[1] * RIB - 3], B];
    parts.push(fill("rib", poly(cuff)), fill("rib", poly(mirror(cuff))));
  }

  parts.push(fill("body", `M ${-nw},0 L ${-S[0]},${S[1]} L ${-w},${A[1]} L ${-w},${hemTop} L ${w},${hemTop} L ${w},${A[1]} L ${S[0]},${S[1]} L ${nw},0 ${neck}`));

  const edge = (y: number) => (y >= A[1] ? w : S[0] + ((w - S[0]) * (y - S[1])) / (A[1] - S[1]));
  for (const b of layout?.bands ?? []) {
    if (b.on !== "sleeves") {
      const y0 = Math.max(S[1] + 5, b.y0), y1 = Math.min(hemTop, b.y1);
      const right: Pt[] = [[edge(y0), y0], ...(y0 < A[1] && y1 > A[1] ? [[w, A[1]] as Pt] : []), [edge(y1), y1]];
      if (y1 > y0) parts.push(fill(b.panel, poly([...right, ...mirror(right).reverse()])));
    }
    if (b.on !== "body" && !g.short) {
      const len = Math.hypot(T[0] - S[0], T[1] - S[1]);
      // Square across the sleeve: the point level with t on the armhole seam (S to A) or the underarm edge (A to B).
      const along = (p: Pt) => (p[0] - S[0]) * dir[0] + (p[1] - S[1]) * dir[1];
      const aA = along(A);
      const t0 = Math.max(0, g.sleeveT(b.y0)), t1 = Math.min(len, g.sleeveT(b.y1));
      const under = (t: number): Pt => {
        const [from, to, u] = t < aA ? [S, A, t / aA] : [A, B, Math.min(1, (t - aA) / (along(B) - aA))];
        return [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u];
      };
      const top = (t: number): Pt => [S[0] + dir[0] * t, S[1] + dir[1] * t];
      const q: Pt[] = [top(t0), top(t1), under(t1), ...(t0 < aA && t1 > aA ? [A] : []), under(t0)];
      if (t1 > t0) parts.push(fill(b.panel, poly(q)), fill(b.panel, poly(mirror(q))));
    }
  }
  if (layout?.sides) {
    const side: Pt[] = [[w - 44, A[1]], [w, A[1]], [w, hemTop], [w - 44, hemTop]];
    parts.push(fill("side", poly(side)), fill("side", poly(mirror(side))));
  }

  if (s.colourBlock) {
    const yokeY = 205;
    const yx = r(S[0] + ((w - S[0]) * (yokeY - S[1])) / (A[1] - S[1]));
    parts.push(fill("yoke", `M ${-nw},0 L ${-S[0]},${S[1]} L ${-yx},${yokeY} L ${yx},${yokeY} L ${S[0]},${S[1]} L ${nw},0 ${neck}`));
    parts.push(stroke("piping", line([-yx, yokeY], [yx, yokeY]), 7));
  }
  if (g.hasHem) {
    parts.push(fill("rib", poly([[-w + 10, hemTop], [w - 10, hemTop], [w - 14, s.lengthMm], [-w + 14, s.lengthMm]])));
    if (s.neck === "rib-collar") parts.push(stroke("piping", line([-w + 12, hemTop + RIB / 2], [w - 12, hemTop + RIB / 2]), 6));
  }

  if (view === "front" && s.pocket === "kangaroo") {
    const py = hemTop - 185;
    parts.push(fill("pocket", poly([[-135, py], [135, py], [185, hemTop], [-185, hemTop]])));
  }
  if (view === "front" && s.pocket === "welt") {
    const py = hemTop - 215;
    const welt: Pt[] = [[125, py], [141, py], [171, py + 125], [155, py + 125]];
    parts.push(fill("pocket", poly(welt)), fill("pocket", poly(mirror(welt))));
  }

  let collarTop = nd;
  if (s.neck === "crew") {
    parts.push(fill("collar", `M ${-nw - 16},7 Q 0,${r(nd * 2 + 34)} ${nw + 16},7 L ${nw},0 ${neck}`));
  } else if (s.neck === "stand") {
    collarTop = -65;
    parts.push(fill("collar", `M ${-nw},0 L ${-nw + 8},-65 L ${nw - 8},-65 L ${nw},0 ${neck}`));
  } else if (s.neck === "rib-collar") {
    collarTop = -40;
    parts.push(fill("collar", `M ${-nw - 6},4 L ${-nw + 10},-36 Q 0,-52 ${nw - 10},-36 L ${nw + 6},4 ${neck.replace(`${-nw},0`, `${-nw - 6},4`)}`));
    parts.push(stroke("piping", `M ${-nw + 4},-18 Q 0,-34 ${nw - 4},-18`, 6));
  } else if (s.neck === "snap-collar") {
    collarTop = -40;
    parts.push(
      view === "front"
        ? fill("collar", poly([[-nw, 0], [-nw + 6, -40], [nw - 6, -40], [nw, 0], [58, nd + 38], [0, nd], [-58, nd + 38]]))
        : fill("collar", `M ${-nw},0 L ${-nw + 6},-40 L ${nw - 6},-40 L ${nw},0 ${neck}`),
    );
  } else if (s.neck === "hood") {
    if (view === "front") {
      parts.push(fill("hood", `M ${-nw - 12},8 C ${-nw - 75},-235 ${nw + 75},-235 ${nw + 12},8 Q 0,${r(nd * 2 + 12)} ${-nw - 12},8 Z`));
      parts.push(stroke("hood", `M ${-nw + 28},22 C ${-nw - 6},-160 ${nw + 6},-160 ${nw - 28},22`, 3));
      parts.push(stroke("drawcord", line([-30, nd + 6], [-34, nd + 135]), 5), stroke("drawcord", line([30, nd + 6], [34, nd + 135]), 5));
    } else {
      parts.push(fill("hood", `M ${-nw - 12},0 C ${-nw - 80},-235 ${nw + 80},-235 ${nw + 12},0 Q 0,70 ${-nw - 12},0 Z`));
      parts.push(stroke("hood", line([0, -176], [0, 34]), 3));
    }
  }

  if (view === "front" && s.opening !== "none") {
    const end = s.opening === "quarter" ? 255 : s.lengthMm;
    parts.push(fill("zip", poly([[-6, collarTop], [6, collarTop], [6, end], [-6, end]])));
    if (s.opening === "quarter") parts.push(fill("zip", poly([[-9, end - 6], [9, end - 6], [9, end + 22], [-9, end + 22]])));
  }
  return parts;
}

function topSide(s: TopShape, layout: GarmentLayout | null): FlatPart[] {
  const g = topGeometry(s);
  const half = Math.round(s.chestMm * 0.3);
  const { hemTop } = g;
  const ua = g.A[1];
  const parts: FlatPart[] = [];
  parts.push(fill("body", `M -60,20 L 60,20 Q ${half - 4},60 ${half},${ua} L ${half - 8},${hemTop} L ${-half + 8},${hemTop} L ${-half},${ua} Q ${-half + 4},60 -60,20 Z`));
  if (s.colourBlock) {
    parts.push(fill("yoke", `M -60,20 L 60,20 Q ${half - 6},60 ${half - 2},205 L ${-half + 2},205 Q ${-half + 6},60 -60,20 Z`));
    parts.push(stroke("piping", line([-half + 2, 205], [half - 2, 205]), 7));
  }
  for (const b of layout?.bands ?? []) {
    const y0 = Math.max(180, b.y0), y1 = Math.min(hemTop, b.y1);
    if (b.on !== "sleeves" && y1 > y0) parts.push(fill(b.panel, poly([[-half + 5, y0], [half - 5, y0], [half - 5, y1], [-half + 5, y1]])));
  }
  if (layout?.sides) parts.push(fill("side", poly([[-44, ua], [44, ua], [44, hemTop], [-44, hemTop]])));
  if (g.hasHem) parts.push(fill("rib", poly([[-half + 12, hemTop], [half - 12, hemTop], [half - 16, s.lengthMm], [-half + 16, s.lengthMm]])));
  const sleeveLen = s.sleeveMm - (g.hasCuff ? RIB : 0);
  const cw = g.short ? 92 : g.hasCuff ? 52 : 60;
  const top = 38;
  parts.push(fill("sleeves", poly([[-88, top], [88, top], [cw, top + sleeveLen], [-cw, top + sleeveLen]])));
  for (const b of layout?.bands ?? []) {
    const t0 = Math.max(0, g.sleeveT(b.y0)), t1 = Math.min(sleeveLen, g.sleeveT(b.y1));
    const hw = (t: number) => 88 + ((cw - 88) * t) / sleeveLen;
    if (b.on !== "body" && !g.short && t1 > t0) parts.push(fill(b.panel, poly([[-hw(t0), top + t0], [hw(t0), top + t0], [hw(t1), top + t1], [-hw(t1), top + t1]])));
  }
  if (g.hasCuff) parts.push(fill("rib", poly([[-cw, top + sleeveLen], [cw, top + sleeveLen], [cw - 3, top + sleeveLen + RIB], [-cw + 3, top + sleeveLen + RIB]])));
  if (s.neck === "hood") parts.push(fill("hood", "M -62,22 C -215,-30 -170,-225 -10,-205 C 95,-195 112,-55 62,22 Z"));
  else if (s.neck === "crew") parts.push(fill("collar", poly([[-62, 6], [62, 6], [62, 22], [-62, 22]])));
  else parts.push(fill("collar", poly([[-64, 22], [-58, s.neck === "stand" ? -62 : -38], [58, s.neck === "stand" ? -62 : -38], [64, 22]])));
  return parts;
}

function beanieParts(s: BeanieShape): FlatPart[] {
  const w = s.widthMm / 2;
  const cuffTop = s.heightMm - s.cuffMm;
  const parts: FlatPart[] = [
    fill("body", `M ${-w},${cuffTop} L ${-w},95 C ${-w},-30 ${w},-30 ${w},95 L ${w},${cuffTop} Z`),
    fill("cuff", poly([[-w - 5, cuffTop], [w + 5, cuffTop], [w + 5, s.heightMm], [-w - 5, s.heightMm]])),
  ];
  for (let x = -w + 15; x < w; x += 15) {
    parts.push({ panel: "cuff", d: line([x, cuffTop + 4], [x, s.heightMm - 4]), role: "line", strokeWidth: 1.2 });
  }
  return parts;
}

function zoneRect(style: GarmentStyle, z: PlacementZone, view: FlatView): Omit<FlatZone, "zone"> | null {
  const s = resolveShape(style);
  if (s.kind === "beanie") {
    return view === "front" ? { x: -z.maxWidthMm / 2, y: s.heightMm - s.cuffMm / 2 - z.maxHeightMm / 2, w: z.maxWidthMm, h: z.maxHeightMm } : null;
  }
  const g = topGeometry(s);
  const centred = (cy: number) => ({ x: -z.maxWidthMm / 2, y: cy - z.maxHeightMm / 2, w: z.maxWidthMm, h: z.maxHeightMm });
  const fromTop = (top: number, cx = 0) => ({ x: cx - z.maxWidthMm / 2, y: top, w: z.maxWidthMm, h: z.maxHeightMm });
  const sleeveTop = g.short ? Math.max(48, 38 + s.sleeveMm - 25 - z.maxHeightMm) : 38 + 120;
  const at: Partial<Record<ZoneId, Partial<Record<FlatView, Omit<FlatZone, "zone">>>>> = {
    "left-chest": { front: { x: 95 - z.maxWidthMm / 2, y: 190 - z.maxHeightMm / 2, w: z.maxWidthMm, h: z.maxHeightMm } },
    "right-chest": { front: { x: -95 - z.maxWidthMm / 2, y: 190 - z.maxHeightMm / 2, w: z.maxWidthMm, h: z.maxHeightMm } },
    "centre-chest": { front: fromTop(g.frontNeck + 110) },
    "full-back": { back: fromTop(s.neck === "hood" ? 135 : 110) },
    "left-sleeve": { left: fromTop(sleeveTop) },
    "right-sleeve": { right: fromTop(sleeveTop) },
    "hood-collar": { back: s.neck === "hood" ? centred(-75) : s.neck === "crew" ? centred(60) : centred(55) },
  };
  return at[z.id]?.[view] ?? null;
}

export function buildFlat(style: GarmentStyle, variantId: string | null | undefined, view: FlatView, layoutId?: string | null): Flat {
  const shape = resolveShape(style, variantId, layoutId);
  const layout = getLayout(style, layoutId);
  const parts = shape.kind === "beanie" ? beanieParts(shape) : view === "front" || view === "back" ? topFrontBack(shape, view, layout) : topSide(shape, layout);
  const zones: FlatZone[] = [];
  for (const z of style.zones) {
    const rect = zoneRect(style, z, view);
    if (rect) zones.push({ zone: z, ...rect });
  }
  const bounds = boundsOf(parts);
  return { view, parts, zones, bounds };
}

/** Where a decoration sits inside its zone: centred (top-aligned on large zones), then moved by its offset. */
export function decorationRect(fz: FlatZone, d: { widthMm: number; heightMm: number; offsetXMm?: number; offsetYMm?: number; rotationDeg?: number }) {
  const max = zoneMaxSize(fz.zone);
  const w = Math.min(d.widthMm, max.widthMm);
  const h = Math.min(d.heightMm, max.heightMm);
  const o = clampOffset(fz.zone, { widthMm: w, heightMm: h, rotationDeg: d.rotationDeg }, d.offsetXMm ?? 0, d.offsetYMm ?? 0);
  return { x: r(fz.x + (fz.w - w) / 2 + o.x), y: r((topAligned(fz.zone.id) ? fz.y : fz.y + (fz.h - h) / 2) + o.y), w, h };
}

export const FLAT_VIEW_LABEL: Record<FlatView, string> = { front: "Front", back: "Back", left: "Left side", right: "Right side" };
