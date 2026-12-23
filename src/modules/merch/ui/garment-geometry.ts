/**
 * Parametric garment surfaces for the 3D preview. A top is modelled the way it hangs on an invisible
 * mannequin: a lofted body with a sloped shoulder and dropped front neck, set-in sleeves that hang in a
 * relaxed A-pose, and soft drape folds. Everything that sits on the garment (zip, pockets, prints)
 * is cut from the same surface functions, so it follows the folds instead of floating over them.
 * Units are metres; s is the distance along the body measured up (+) or down (-) from the neck seam.
 */
import * as THREE from "three";
import type { TopShape } from "../domain/catalogue";

const { lerp, clamp, smoothstep } = THREE.MathUtils;
const TEX_PER_M = 20; // the fabric texture tile is 50 mm wide

export type SurfaceFn = (u: number, v: number) => THREE.Vector3;

/** Grid surface. closed = the u direction wraps (tubes); the seam normals are welded so it stays invisible. */
export function gridGeometry(fn: SurfaceFn, nu: number, nv: number, closed = false, uv?: (u: number, v: number) => [number, number]): THREE.BufferGeometry {
  const pos = new Float32Array((nu + 1) * (nv + 1) * 3);
  const uvs = new Float32Array((nu + 1) * (nv + 1) * 2);
  let k = 0, q = 0;
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv;
      const pt = fn(u, v);
      pos[k++] = pt.x; pos[k++] = pt.y; pos[k++] = pt.z;
      const t = uv ? uv(u, v) : [u, v];
      uvs[q++] = t[0]; uvs[q++] = t[1];
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (closed) {
    const n = g.getAttribute("normal") as THREE.BufferAttribute;
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let j = 0; j <= nv; j++) {
      const i0 = j * (nu + 1), i1 = i0 + nu;
      a.fromBufferAttribute(n, i0).add(b.fromBufferAttribute(n, i1)).normalize();
      n.setXYZ(i0, a.x, a.y, a.z);
      n.setXYZ(i1, a.x, a.y, a.z);
    }
  }
  return g;
}

interface Ring { w: number; d: number; n: number; tilt: number; ripple: number }
type Key = [s: number, w: number, d: number, n: number];

function sample(keys: Key[], s: number): [number, number, number] {
  if (s >= keys[0][0]) return [keys[0][1], keys[0][2], keys[0][3]];
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (s >= b[0]) {
      const t = (s - a[0]) / (b[0] - a[0] || 1);
      return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
    }
  }
  const z = keys[keys.length - 1];
  return [z[1], z[2], z[3]];
}

const NECK: Record<TopShape["neck"], { w: number; d: number; front: number; height: number; topScale: number }> = {
  crew: { w: 0.096, d: 0.082, front: 0.062, height: 0.012, topScale: 0.84 },
  hood: { w: 0.088, d: 0.078, front: 0.05, height: 0, topScale: 1 },
  stand: { w: 0.078, d: 0.07, front: 0.03, height: 0.075, topScale: 0.96 },
  "rib-collar": { w: 0.08, d: 0.072, front: 0.035, height: 0.05, topScale: 0.9 },
  "snap-collar": { w: 0.08, d: 0.072, front: 0.035, height: 0.028, topScale: 0.97 },
};

export interface TopModel {
  W: number; D: number; L: number;
  /** Height of the rib or elastic hem band (0 for a plain hem). */
  hem: number;
  collarTop: number;
  /** Nominal s of the front neck seam (it sits lower than the shoulder point). */
  frontNeck: number;
  sleeveLen: number; cuff: number; short: boolean;
  point(s: number, x: number, side: 1 | -1, lift?: number): THREE.Vector3;
  /** A full ring of body between two heights. */
  loft(s0: number, s1: number, rows: number, lift?: number): THREE.BufferGeometry;
  /** A patch on the front (side 1) or back (-1). map returns [x, s]; u runs left to right as the viewer reads it. */
  patch(side: 1 | -1, map: (u: number, v: number) => [number, number], lift: number | ((u: number, v: number) => number), nu?: number, nv?: number, plainUv?: boolean): THREE.BufferGeometry;
  sleevePoint(side: 1 | -1, t: number, ang: number, lift?: number): THREE.Vector3;
  sleeveRadius(t: number): number;
  sleeve(side: 1 | -1, t0: number, t1: number, rows: number, lift?: number): THREE.BufferGeometry;
  /** Part of the body ring around angle tc (0 = wearer's left side seam, PI = right). */
  arc(s0: number, s1: number, rows: number, tc: number, half: number, lift?: number): THREE.BufferGeometry;
  /** centre shifts the patch round the arm, in radians toward the viewer's right. */
  sleevePatch(side: 1 | -1, t0: number, t1: number, halfArc: number, lift: number, centre?: number): THREE.BufferGeometry;
  hoodPoint(t: number, v: number, lift?: number): THREE.Vector3;
  hoodOpen(v: number): number;
  hood(): THREE.BufferGeometry;
  /** dx, dy move the patch in metres: right as the viewer reads it, and down. */
  hoodPatch(widthM: number, heightM: number, lift: number, dx?: number, dy?: number): THREE.BufferGeometry;
  hoodRim(): THREE.Vector3[];
  foldCollar(): THREE.BufferGeometry;
}

export function buildTop(shape: TopShape): TopModel {
  const W = (shape.chestMm / 2000) * 0.86;
  const D = W * 0.5;
  const L = shape.lengthMm / 1000;
  const hem = shape.hem === "rib" ? 0.06 : shape.hem === "elastic" ? 0.035 : 0;
  const bodyEnd = -(L - hem);
  const neck = NECK[shape.neck];
  const short = shape.sleeveMm < 350;
  const drop = 0.05;
  const shW = W * (short ? 0.9 : 0.94);
  const gather = shape.hem === "rib" ? 0.92 : 0.95;

  const keys: Key[] = [
    [neck.height, neck.w * neck.topScale, neck.d * neck.topScale, 2],
    [0, neck.w, neck.d, 2],
    [-drop, shW, D * 0.74, 2.3],
    [-drop - 0.02, lerp(shW, W, 0.6), D * 0.84, 2.4],
    [-drop - 0.055, W * 0.995, D * 0.94, 2.5],
    [-0.23, W, D, 2.6],
    [-L * 0.62, W * 0.985, D * 0.97, 2.6],
    ...(hem > 0
      ? ([[bodyEnd - 0.004, W * 1.005, D * 1.01, 2.6], [bodyEnd - 0.016, W * gather, D * gather, 2.5], [-L, W * gather * 0.985, D * gather * 0.985, 2.5]] as Key[])
      : ([[-L, W * 1.01, D * 1.0, 2.6]] as Key[])),
  ];

  const ring = (s: number): Ring => {
    const [w, d, n] = sample(keys, s);
    return { w, d, n, tilt: smoothstep(s, -0.11, -0.005), ripple: shape.hem === "elastic" && s < bodyEnd + 0.004 ? 1 : 0 };
  };

  // Drape: soft vertical folds that deepen toward a gathered hem, plus broad low-amplitude undulation.
  const fold = (x: number, s: number, side: number, r: Ring): number => {
    const edge = 1 - Math.pow(Math.abs(x / r.w), 2);
    const low = hem > 0 ? smoothstep(-s, L * 0.45, -bodyEnd) * (1 - smoothstep(-s, -bodyEnd, -bodyEnd + 0.014)) : smoothstep(-s, L * 0.5, L) * 0.5;
    const drape = low * 0.05 * (Math.sin(x * 34 + side * 1.3) + 0.55 * Math.sin(x * 67 + side * 2.1 + s * 3));
    const broad = 0.014 * Math.sin(x * 9 + s * 6.5 + side) * smoothstep(-s, 0.1, 0.25);
    const ripple = r.ripple * 0.035 * Math.sin(x * 150);
    return (drape + broad + ripple) * edge;
  };

  const point = (s: number, x: number, side: 1 | -1, lift = 0): THREE.Vector3 => {
    const r = ring(s);
    const xn = clamp(x / r.w, -1, 1);
    const prof = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(xn), r.n)), 1 / r.n);
    const zr = side * prof;
    const z = zr * (r.d * (1 + fold(x, s, side, r)) + lift);
    // The neckline dips at the front and rises slightly at the back; this fades out by the chest.
    const y = s - r.tilt * zr * lerp(-0.012, neck.front, (zr + 1) / 2);
    return new THREE.Vector3(xn * (r.w + lift), y, z);
  };

  const loft = (s0: number, s1: number, rows: number, lift = 0) => {
    const circ = Math.round(2.6 * W * TEX_PER_M);
    return gridGeometry((u, v) => {
      const t = u * Math.PI * 2;
      const s = lerp(s0, s1, v);
      const r = ring(s);
      const c = Math.cos(t), sn = Math.sin(t);
      const x = r.w * Math.sign(c) * Math.pow(Math.abs(c), 2 / r.n);
      return point(s, x, sn >= 0 ? 1 : -1, lift);
    }, 96, rows, true, (u, v) => [u * circ, lerp(s0, s1, v) * TEX_PER_M]);
  };

  const arc = (s0: number, s1: number, rows: number, tc: number, half: number, lift = 0) =>
    gridGeometry((u, v) => {
      const t = tc + (u - 0.5) * 2 * half;
      const s = lerp(s0, s1, v);
      const r = ring(s);
      const c = Math.cos(t);
      return point(s, r.w * Math.sign(c) * Math.pow(Math.abs(c), 2 / r.n), Math.sin(t) >= 0 ? 1 : -1, lift);
    }, 16, rows, false, (u, v) => [u * 6, lerp(s0, s1, v) * TEX_PER_M]);

  const patch: TopModel["patch"] = (side, map, lift, nu = 24, nv = 16, plainUv = false) =>
    gridGeometry((u, v) => {
      const [x, s] = map(side === 1 ? u : 1 - u, v);
      return point(s, x, side, typeof lift === "number" ? lift : lift(u, v));
    }, nu, nv, false, plainUv ? undefined : (u, v) => {
      const [x, s] = map(side === 1 ? u : 1 - u, v);
      return [x * TEX_PER_M, s * TEX_PER_M];
    });

  // --- Sleeves -------------------------------------------------------------------------------
  const sleeveLen = shape.sleeveMm / 1000;
  const cuff = shape.cuffs === "rib" ? 0.055 : shape.cuffs === "elastic" ? 0.03 : 0;
  const A = short ? 0.72 : 0.47; // angle from vertical
  const R0 = short ? 0.098 : 0.094;
  const cuffR = shape.cuffs === "rib" ? 0.044 : 0.05;
  const fabricEnd = sleeveLen - cuff;
  const sleeveRadius = (t: number): number => {
    if (short) return lerp(R0, 0.09, clamp(t / sleeveLen, 0, 1));
    if (t <= 0) return R0;
    if (t >= fabricEnd) return cuffR * (shape.cuffs === "rib" ? lerp(1, 0.94, (t - fabricEnd) / (cuff || 1)) : 1);
    const body = lerp(R0, cuff > 0 ? 0.062 : 0.058, Math.pow(t / fabricEnd, 0.8));
    return cuff > 0 ? lerp(body, cuffR, smoothstep(t, fabricEnd - 0.014, fabricEnd)) : body;
  };
  const sleevePoint = (side: 1 | -1, t: number, ang: number, lift = 0): THREE.Vector3 => {
    const f = clamp(t / sleeveLen, 0, 1);
    const a = A - (short ? 0 : 0.16 * f * f); // the forearm hangs a little straighter than the upper arm
    const dir = new THREE.Vector3(side * Math.sin(A), -Math.cos(A), 0);
    const out = new THREE.Vector3(side * Math.cos(a), Math.sin(a), 0);
    const r = sleeveRadius(t);
    const centre = new THREE.Vector3(side * (shW - 0.012), -drop + 0.004, 0)
      .addScaledVector(new THREE.Vector3(side * Math.cos(A), Math.sin(A), 0), -R0)
      .addScaledVector(dir, Math.max(0, t));
    if (t < 0) centre.x += side * t; // the sleeve head runs straight into the body so nothing pokes through the shoulder
    centre.x -= side * 0.07 * f * f * (short ? 0 : 1);
    centre.z += (short ? 0.01 : 0.055) * f * f;
    let wr = 0;
    if (!short && t > 0 && t < fabricEnd) {
      const elbow = Math.exp(-Math.pow((f - 0.52) / 0.16, 2));
      const stack = smoothstep(t, fabricEnd - 0.17, fabricEnd - 0.02) * (cuff > 0 ? 1 : 0.4);
      wr = 0.03 * elbow * Math.sin(t * 58 + 2.4 * Math.sin(ang + 0.6)) + 0.06 * stack * Math.sin(t * 95 + 1.7 * Math.cos(ang));
    }
    if (shape.cuffs === "elastic" && t >= fabricEnd) wr = 0.05 * Math.sin(ang * 14);
    const rr = r * (1 + wr) + lift;
    return centre.addScaledVector(out, rr * Math.cos(ang)).add(new THREE.Vector3(0, 0, rr * 0.78 * Math.sin(ang)));
  };
  const sleeve = (side: 1 | -1, t0: number, t1: number, rows: number, lift = 0) =>
    gridGeometry((u, v) => sleevePoint(side, lerp(t0, t1, v), u * Math.PI * 2, lift), 40, rows, true, (u, v) => [u * 12, lerp(t0, t1, v) * TEX_PER_M]);
  const sleevePatch = (side: 1 | -1, t0: number, t1: number, halfArc: number, lift: number, centre = 0) =>
    gridGeometry((u, v) => sleevePoint(side, lerp(t1, t0, v), -side * ((u - 0.5) * 2 * halfArc + centre), lift), 12, 24);

  // --- Hood ----------------------------------------------------------------------------------
  const PHI = 0.6 * Math.PI;
  const hoodOpen = (v: number) => (v >= 0.84 ? 0 : 0.4 * Math.PI * Math.pow(Math.sin((Math.PI * v) / 0.84), 0.6));
  const hoodPoint = (t: number, v: number, lift = 0): THREE.Vector3 => {
    const sn = Math.sin(t), cs = Math.cos(t);
    const base = point(0, neck.w * sn, cs >= 0 ? 1 : -1, lift);
    // point() derives z from x, so place the neck ring explicitly as an ellipse to keep t meaningful.
    base.z = (neck.d + lift) * cs;
    base.y = -cs * lerp(-0.012, neck.front, (cs + 1) / 2);
    const phi = (1 - v) * PHI;
    const rho = Math.sin(phi);
    const slump = 0.02 * Math.sin(3 * t + 0.4) * rho * v; // an empty hood is never a perfect dome
    const e = new THREE.Vector3(
      (0.136 + lift) * rho * sn,
      0.1 + (0.145 + lift) * Math.cos(phi) + slump * 0.4,
      -0.035 + ((cs > 0 ? 0.1 : 0.165) + lift) * rho * cs * (1 + slump),
    );
    return base.lerp(e, smoothstep(v, 0, 0.42));
  };
  const hood = () =>
    gridGeometry((u, v) => {
      const o = hoodOpen(v);
      return hoodPoint(o + u * (Math.PI * 2 - 2 * o), v);
    }, 72, 36, false, (u, v) => [u * 14, v * 7]);
  const hoodRim = () => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) { const v = (i / 24) * 0.84; pts.push(hoodPoint(hoodOpen(v), v, 0.002)); }
    for (let i = 23; i >= 0; i--) { const v = (i / 24) * 0.84; pts.push(hoodPoint(-hoodOpen(v), v, 0.002)); }
    return pts;
  };
  const hoodPatch = (widthM: number, heightM: number, lift: number, dx = 0, dy = 0) => {
    const dt = widthM / 0.14, dv = heightM / (0.145 * PHI);
    const v0 = 0.3 - dy / (0.145 * PHI);
    return gridGeometry((u, v) => hoodPoint(Math.PI + (u - 0.5) * dt + dx / 0.14, v0 + v * dv, lift), 16, 12);
  };

  // Fold-down collar leaf (coach jacket): rolls outward from the top of the collar stand, open at the front.
  const foldCollar = () =>
    gridGeometry((u, v) => {
      const gap = 0.1;
      const t = gap + u * (Math.PI * 2 - 2 * gap); // 0 = centre front
      const sn = Math.sin(t), cs = Math.cos(t);
      const r = ring(neck.height);
      const top = point(neck.height, r.w * sn, cs >= 0 ? 1 : -1);
      top.z = r.d * cs;
      const front = Math.pow(Math.max(0, cs), 2);
      const len = 0.05 + 0.03 * front;
      const outward = 0.01 + 0.022 * Math.sin(v * Math.PI * 0.5);
      top.x += sn * outward;
      top.z += cs * outward;
      top.y += 0.006 * Math.sin(v * Math.PI) - len * v * v;
      return top;
    }, 64, 6, false, (u, v) => [u * 8, v]);

  return {
    W, D, L, hem, collarTop: neck.height, frontNeck: -neck.front, sleeveLen, cuff, short,
    point, loft, arc, patch, sleevePoint, sleeveRadius, sleeve, sleevePatch, hoodPoint, hoodOpen, hood, hoodPatch, hoodRim, foldCollar,
  };
}

/** Knitted beanie: a lathe profile with crown darts and a turned-up cuff. */
export function buildBeanie(r: number, h: number, cuff: number): { crown: THREE.BufferGeometry; cuff: THREE.BufferGeometry } {
  const crown = gridGeometry((u, v) => {
    const t = u * Math.PI * 2;
    // v: 0 at the brim, 1 at the top. The crown closes with four darts.
    const y = cuff * 0.3 + (h - cuff * 0.3) * Math.sin(v * Math.PI * 0.5);
    const taper = Math.cos(Math.pow(v, 1.7) * Math.PI * 0.5);
    const darts = 1 + 0.035 * Math.cos(4 * t) * smoothstep(v, 0.45, 0.95);
    const rr = r * Math.max(0.02, taper) * darts;
    return new THREE.Vector3(rr * Math.cos(t), y, rr * Math.sin(t));
  }, 64, 28, true, (u, v) => [u * 14, v * 5]);
  const cuffG = gridGeometry((u, v) => {
    const t = u * Math.PI * 2;
    // Rolled lip at the bottom, slightly proud of the crown.
    const lip = Math.sin(Math.min(1, v * 6) * Math.PI * 0.5);
    const rr = r + 0.003 + 0.006 * lip - 0.002 * smoothstep(v, 0.85, 1);
    return new THREE.Vector3(rr * Math.cos(t), v * cuff, rr * Math.sin(t));
  }, 64, 10, true, (u, v) => [u * 14, v * 2]);
  return { crown, cuff: cuffG };
}
