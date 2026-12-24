"use client";

/**
 * 3D garment preview: .glb models (GarmentModel.tsx) where one exists, code-drawn geometry otherwise. Loaded only through GarmentViewer (next/dynamic, ssr: false) so three.js never
 * reaches the server bundle or pages that do not show the designer.
 * Units are metres. The surfaces come from garment-geometry.ts, sized from the catalogue shape.
 */
import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { CATALOGUE, getLayout, resolveShape, type BeanieShape, type PanelId, type PlacementZone, type TopShape, type ViewId } from "../domain/catalogue";
import { modelFor } from "../domain/garment-model";
import { STITCHED, decorationExtentMm, decorationTexture, decorationTextureKey } from "./decoration-texture";
import { buildBeanie, buildTop } from "./garment-geometry";
import { CameraRig, GarmentModel, StudioLighting, VIEW_PRESETS, clearGarmentAssets } from "./GarmentModel";
import { decorationCentre, offsetForCentre, panelColour, topAligned, type Decoration, type DesignConfig } from "../domain/schema";
import { DecoHandles, cornerOffsetsMm } from "./DecoHandles";
import { roamBox, type ArtworkSources, type DragTarget } from "./shared";

const mm = (v: number) => v / 1000;
const { lerp, smoothstep } = THREE.MathUtils;

type Weave = "knit" | "rib" | "woven";

function greyTexture(size: number, value: (x: number, y: number) => number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = value(x, y);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

const noise = (x: number, y: number) => (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;

/** Height maps, one 50 mm tile each: jersey/fleece knit, 1x1 rib, and a fine woven shell. */
function useFabricMaps(): Record<Weave, THREE.Texture> {
  const maps = useMemo(() => ({
    knit: greyTexture(128, (x, y) => 178 + ((x % 4 < 2 ? 1 : 0) + ((y + (x % 8 < 4 ? 0 : 2)) % 4 < 2 ? 1 : 0)) * 16 + noise(x, y) * 26),
    rib: greyTexture(128, (x, y) => 150 + 90 * Math.pow(Math.abs(Math.sin((x / 128) * Math.PI * 16)), 0.7) + noise(x, y) * 10),
    woven: greyTexture(128, (x, y) => 205 + ((x + y) % 2) * 10 + noise(x, y) * 8),
  }), []);
  useEffect(() => () => Object.values(maps).forEach((t) => t.dispose()), [maps]);
  return maps;
}

function Fabric({ colour, maps, weave = "knit" }: { colour: string; maps: Record<Weave, THREE.Texture>; weave?: Weave }) {
  const woven = weave === "woven";
  return (
    <meshStandardMaterial color={colour} roughness={woven ? 0.58 : 0.94} metalness={0} bumpMap={maps[weave]} bumpScale={weave === "rib" ? 2.2 : woven ? 0.25 : 0.7}
      roughnessMap={woven ? null : maps[weave]} side={THREE.DoubleSide} />
  );
}

/** Builds geometry once per dependency change and frees it afterwards. */
function useGeo<T extends Record<string, THREE.BufferGeometry | null>>(build: () => T, deps: unknown[]): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geo = useMemo(build, deps);
  useEffect(() => () => Object.values(geo).forEach((g) => g?.dispose()), [geo]);
  return geo;
}

const RAISED = STITCHED;

function Print({ d, src, build }: { d: Decoration; src?: string; build: (lift: number) => THREE.BufferGeometry }) {
  const invalidate = useThree((s) => s.invalidate);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tex = useMemo(() => decorationTexture(d, src, invalidate, !!d.rotationDeg), [decorationTextureKey(d), src, invalidate]);
  useEffect(() => () => tex.dispose(), [tex]);
  const raised = RAISED.has(d.method);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { geo } = useGeo(() => ({ geo: build(raised ? 0.0055 : 0.003) }), [raised, build]);
  return (
    <mesh geometry={geo} renderOrder={2}>
      <meshStandardMaterial key={STITCHED.has(d.method) ? "thread" : "ink"} map={tex} bumpMap={STITCHED.has(d.method) ? tex : null} bumpScale={3} transparent alphaTest={0.05} roughness={STITCHED.has(d.method) ? 0.6 : raised ? 0.75 : 0.95} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-4} />
    </mesh>
  );
}

/** A rotated print is drawn on a square patch big enough for the turned artwork, centred where the artwork is. */
function printBox(zone: PlacementZone, d: Decoration, hooded: boolean): Decoration {
  if (!d.rotationDeg) return d;
  const side = decorationExtentMm(d);
  const hangs = topAligned(zone.id) || (zone.id === "hood-collar" && hooded);
  return { ...d, widthMm: side, heightMm: side, offsetYMm: d.offsetYMm + (hangs ? (d.heightMm - side) / 2 : 0) };
}

/**
 * Pale sheet over the area the artwork can move in. Dragging on it moves the decoration: the hit point's
 * UV is the position inside that area, so the artwork follows the pointer across the curved surface.
 */
function ZoneDrag({ d, target, build }: { d: Decoration; target: DragTarget; build: (lift: number) => THREE.BufferGeometry }) {
  const controls = useThree((s) => s.controls) as { enabled: boolean } | null;
  const dragging = useRef(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { geo } = useGeo(() => ({ geo: build(0.006) }), [build]);
  const move = (e: ThreeEvent<PointerEvent>) => {
    if (!dragging.current || !e.uv) return;
    const { zone } = target, box = roamBox(zone);
    const o = offsetForCentre(zone, d, box.x + e.uv.x * box.w - zone.maxWidthMm / 2, box.y + (1 - e.uv.y) * box.h);
    if (o.x !== d.offsetXMm || o.y !== d.offsetYMm) target.onMove(o.x, o.y, d.id);
  };
  const end = (e: ThreeEvent<PointerEvent>) => {
    dragging.current = false;
    if (controls) controls.enabled = true;
    (e.target as Element).releasePointerCapture?.(e.pointerId);
  };
  return (
    <mesh geometry={geo} renderOrder={3}
      onPointerDown={(e) => { e.stopPropagation(); dragging.current = true; if (controls) controls.enabled = false; (e.target as Element).setPointerCapture?.(e.pointerId); move(e); }}
      onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <meshBasicMaterial color="#ffffff" transparent opacity={0.14} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

function Metal({ colour }: { colour: string }) {
  return <meshStandardMaterial color={colour} roughness={0.35} metalness={0.75} />;
}

function Top({ shape, config, artwork, maps, drag }: { shape: TopShape; config: DesignConfig; artwork: ArtworkSources; maps: Record<Weave, THREE.Texture>; drag?: DragTarget | null }) {
  const c = (p: PanelId) => panelColour(config, p);
  const shapeKey = JSON.stringify(shape);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const m = useMemo(() => buildTop(shape), [shapeKey]);
  const shell: Weave = CATALOGUE[config.styleId].hsChapter === "62" ? "woven" : "knit";
  const trim: Weave = shape.hem === "rib" ? "rib" : shell;
  const cuffWeave: Weave = shape.cuffs === "rib" ? "rib" : shell;
  const bodyEnd = -(m.L - m.hem);
  const yokeEnd = -0.21;
  const hood = shape.neck === "hood";
  const zipTop = shape.neck === "crew" || hood ? 0 : m.collarTop;
  const zipBottom = shape.opening === "quarter" ? -0.25 : -m.L;

  const g = useGeo(() => {
    const fabricEnd = m.sleeveLen - m.cuff;
    const cord = (sd: 1 | -1) => {
      const pts = [m.hoodPoint(sd * m.hoodOpen(0.07), 0.07, 0.004)];
      for (let i = 0; i <= 8; i++) {
        const s = lerp(-0.035, -0.25, i / 8);
        pts.push(m.point(s, sd * (0.03 + 0.012 * Math.sin(i * 0.9) + 0.012 * (i / 8)), 1, 0.008));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.0034, 6);
    };
    const welt = (sd: number) => m.patch(1, (u, v) => [sd * (m.W * 0.4 + 0.055 * v) + (u - 0.5) * 0.02, lerp(bodyEnd + 0.24, bodyEnd + 0.1, v)], 0.003, 2, 10);
    return {
      yoke: shape.colourBlock ? m.loft(0, yokeEnd, 16) : null,
      body: m.loft(shape.colourBlock ? yokeEnd : 0, bodyEnd, 56),
      piping: shape.colourBlock ? m.loft(yokeEnd + 0.007, yokeEnd - 0.007, 2, 0.002) : null,
      hem: m.hem > 0 ? m.loft(bodyEnd, -m.L, 10) : null,
      hemStripe: m.hem > 0 && shape.neck === "rib-collar" ? m.loft(-m.L + m.hem * 0.62, -m.L + m.hem * 0.38, 2, 0.0015) : null,
      collar: m.collarTop > 0 ? m.loft(m.collarTop, 0, 8) : null,
      collarStripe: shape.neck === "rib-collar" ? m.loft(m.collarTop * 0.66, m.collarTop * 0.4, 2, 0.0015) : null,
      leaf: shape.neck === "snap-collar" ? m.foldCollar() : null,
      label: m.patch(-1, (u, v) => [(u - 0.5) * 0.045, lerp(-0.022, -0.05, v)], -0.003, 2, 2),
      sleeveL: m.sleeve(1, -0.05, fabricEnd, m.short ? 14 : 48),
      sleeveR: m.sleeve(-1, -0.05, fabricEnd, m.short ? 14 : 48),
      cuffL: m.cuff > 0 ? m.sleeve(1, fabricEnd, m.sleeveLen, 6) : null,
      cuffR: m.cuff > 0 ? m.sleeve(-1, fabricEnd, m.sleeveLen, 6) : null,
      hood: hood ? m.hood() : null,
      rim: hood ? new THREE.TubeGeometry(new THREE.CatmullRomCurve3(m.hoodRim()), 96, 0.0075, 8) : null,
      cordL: hood ? cord(1) : null,
      cordR: hood ? cord(-1) : null,
      zipTape: shape.opening !== "none" ? m.patch(1, (u, v) => [(u - 0.5) * 0.024, lerp(zipTop, zipBottom, v)], 0.0025, 2, 64) : null,
      zipTeeth: shape.opening !== "none" ? m.patch(1, (u, v) => [(u - 0.5) * 0.007, lerp(zipTop, zipBottom, v)], 0.0042, 1, 64, true) : null,
      kangaroo: shape.pocket === "kangaroo"
        ? m.patch(1, (u, v) => [(u - 0.5) * 2 * m.W * (0.4 + 0.24 * smoothstep(v, 0.1, 0.75)), lerp(bodyEnd + 0.2, bodyEnd + 0.006, v)],
          (u, v) => 0.004 + 0.008 * Math.sin(Math.PI * u) * Math.sqrt(Math.sin(Math.PI * v)), 28, 14)
        : null,
      pocketEdge: shape.pocket === "kangaroo"
        ? new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 41 }, (_, i) => {
          // Down one hand opening, across the top, and down the other.
          const f = i / 40;
          const v = f < 0.3 ? 0.78 * (1 - f / 0.3) : f > 0.7 ? 0.78 * ((f - 0.7) / 0.3) : 0;
          const u = f < 0.3 ? 0 : f > 0.7 ? 1 : (f - 0.3) / 0.4;
          return m.point(lerp(bodyEnd + 0.2, bodyEnd + 0.006, v), (u - 0.5) * 2 * m.W * (0.4 + 0.24 * smoothstep(v, 0.1, 0.75)), 1, 0.0045);
        })), 80, 0.0022, 5)
        : null,
      weltL: shape.pocket === "welt" ? welt(1) : null,
      weltR: shape.pocket === "welt" ? welt(-1) : null,
    };
  }, [m]);

  const layout = getLayout(CATALOGUE[config.styleId], config.layoutId);
  const bands = useGeo(() => {
    const out: Record<string, THREE.BufferGeometry> = {};
    (layout?.bands ?? []).forEach((b, i) => {
      const lift = Math.min(0.0024, 0.0008 + i * 0.001); // later bands sit clear of earlier ones so they never z-fight, and all stay under the artwork (3 mm)
      if (b.on !== "sleeves") out[`${i}:${b.panel}:body`] = m.loft(-b.y0 / 1000, Math.max(bodyEnd, -b.y1 / 1000), 4, lift);
      if (b.on !== "body" && !m.short) {
        const l = m.sleeveBand(1, -b.y0 / 1000, -b.y1 / 1000, lift), r = m.sleeveBand(-1, -b.y0 / 1000, -b.y1 / 1000, lift);
        if (l) out[`${i}:${b.panel}:l`] = l;
        if (r) out[`${i}:${b.panel}:r`] = r;
      }
    });
    if (layout?.sides) {
      out["s:side:l"] = m.arc(m.underarm, bodyEnd, 24, 0, 0.36, 0.0012);
      out["s:side:r"] = m.arc(m.underarm, bodyEnd, 24, Math.PI, 0.36, 0.0012);
    }
    return out;
  }, [m, layout]);

  const teeth = useMemo(() => {
    const t = greyTexture(8, (_x, y) => (y % 4 < 2 ? 235 : 70));
    t.repeat.set(1, (zipTop - zipBottom) / 0.012);
    return t;
  }, [zipTop, zipBottom]);
  useEffect(() => () => teeth.dispose(), [teeth]);

  const src = (d?: Decoration) => (d?.artworkId ? artwork[d.artworkId] : undefined);
  // A Box is a decoration or a whole zone: the same builders place both, so the drag sheet lines up with the print.
  type Box = { widthMm: number; heightMm: number; offsetXMm?: number; offsetYMm?: number };
  const onBody = (side: 1 | -1, cx: number, top: (h: number) => number) => (d: Box) => (lift: number) => {
    const w = mm(d.widthMm), h = mm(d.heightMm), t = top(h) - mm(d.offsetYMm ?? 0), x = cx + side * mm(d.offsetXMm ?? 0);
    return m.patch(side, (u, v) => [x + (u - 0.5) * w, lerp(t - h, t, v)], lift, 24, 16, true);
  };
  const onSleeve = (side: 1 | -1, zoneH: number) => (d: Box) => (lift: number) => {
    const h = mm(d.heightMm);
    // Anchored on the zone height so moving or resizing the artwork never shifts the zone itself.
    const t0 = Math.max(0.01, Math.min(0.12, m.sleeveLen - m.cuff - mm(zoneH) - 0.01)) + mm(d.offsetYMm ?? 0);
    const r = m.sleeveRadius(t0 + h / 2);
    return m.sleevePatch(side, t0, t0 + h, mm(d.widthMm) / 2 / r, lift, mm(d.offsetXMm ?? 0) / r);
  };
  const zones = CATALOGUE[config.styleId].zones;
  const zoneOf = (id: string) => zones.find((z) => z.id === id)!;
  const place: Record<string, (d: Box) => (lift: number) => THREE.BufferGeometry> = {
    "left-chest": onBody(1, Math.min(0.095, m.W * 0.5), (h) => -0.19 + h / 2),
    "right-chest": onBody(1, -Math.min(0.095, m.W * 0.5), (h) => -0.19 + h / 2),
    "centre-chest": onBody(1, 0, () => m.frontNeck - 0.11),
    "full-back": onBody(-1, 0, () => -0.102 - (hood ? 0.03 : 0)),
    "hood-collar": (d) => hood
      ? (lift: number) => m.hoodPatch(mm(d.widthMm), mm(d.heightMm), lift, mm(d.offsetXMm ?? 0), mm(d.offsetYMm ?? 0) - mm(zoneOf("hood-collar").maxHeightMm - d.heightMm) / 2)
      : onBody(-1, 0, (h) => -0.035 - mm(zoneOf("hood-collar").maxHeightMm) / 2 + h / 2)(d),
    "left-sleeve": onSleeve(1, zoneOf("left-sleeve").maxHeightMm),
    "right-sleeve": onSleeve(-1, zoneOf("right-sleeve").maxHeightMm),
  };
  const prints = useMemo(() => config.decorations.flatMap((d) => (place[d.zoneId] ? [{ d, build: place[d.zoneId](printBox(zoneOf(d.zoneId), d, hood)) }] : [])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, config.decorations, hood]);
  const dragD = drag && config.decorations.find((d) => d.id === drag.id);
  // Where the handles sit: a 2 mm patch is placed at each corner of the artwork and its middle is the point on the cloth.
  const handles = useMemo(() => {
    if (!drag || !dragD || !place[drag.zone.id]) return null;
    const z = drag.zone, c = decorationCentre(z, dragD);
    const at = (x: number, y: number) => {
      const g = place[z.id]({ widthMm: 2, heightMm: 2, offsetXMm: c.x + x, offsetYMm: c.y + y - (topAligned(z.id) ? 1 : z.maxHeightMm / 2) })(0.006);
      g.computeBoundingBox();
      const p = g.boundingBox!.getCenter(new THREE.Vector3());
      g.dispose();
      return p;
    };
    return { centre: at(0, 0), corners: cornerOffsetsMm(dragD).map(([x, y]) => at(x, y)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, drag?.zone, hood, dragD?.widthMm, dragD?.heightMm, dragD?.rotationDeg, dragD?.offsetXMm, dragD?.offsetYMm]);
  const dragBuild = useMemo(() => {
    if (!drag || !place[drag.zone.id]) return null;
    const z = drag.zone, box = roamBox(z);
    const hangs = topAligned(z.id) || (z.id === "hood-collar" && hood);
    return place[z.id]({ widthMm: box.w, heightMm: box.h, offsetXMm: (z.roam.right - z.roam.left) / 2, offsetYMm: hangs ? -z.roam.up : (z.roam.down - z.roam.up) / 2 });
  },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, drag?.zone.id, hood]);

  const zipHead = shape.opening !== "none" ? m.point(zipTop - 0.014, 0, 1, 0.007) : null;
  const zipStop = shape.opening === "quarter" ? m.point(zipBottom, 0, 1, 0.006) : null;
  const eyelet = (sd: 1 | -1) => m.hoodPoint(sd * m.hoodOpen(0.07), 0.07, 0.004);
  const cordEnd = (sd: 1 | -1) => m.point(-0.25, sd * (0.042 + 0.012 * Math.sin(7.2)), 1, 0.008);

  return (
    <group position={[0, m.L / 2 + (hood ? -0.08 : 0.0), 0]}>
      {g.yoke && <mesh geometry={g.yoke}><Fabric colour={c("yoke")} maps={maps} weave={shell} /></mesh>}
      <mesh geometry={g.body}><Fabric colour={c("body")} maps={maps} weave={shell} /></mesh>
      {g.piping && <mesh geometry={g.piping}><Fabric colour={c("piping")} maps={maps} weave="woven" /></mesh>}
      {g.hem && <mesh geometry={g.hem}><Fabric colour={c("rib")} maps={maps} weave={trim} /></mesh>}
      {g.hemStripe && <mesh geometry={g.hemStripe}><Fabric colour={c("piping")} maps={maps} weave="rib" /></mesh>}
      {g.collar && <mesh geometry={g.collar}><Fabric colour={c(shape.neck === "crew" ? "rib" : "collar")} maps={maps} weave={shape.neck === "crew" || shape.neck === "rib-collar" ? "rib" : shell} /></mesh>}
      {g.collarStripe && <mesh geometry={g.collarStripe}><Fabric colour={c("piping")} maps={maps} weave="rib" /></mesh>}
      {g.leaf && <mesh geometry={g.leaf}><Fabric colour={c("collar")} maps={maps} weave={shell} /></mesh>}
      <mesh geometry={g.label}><meshStandardMaterial color="#f4f4f0" roughness={0.8} side={THREE.DoubleSide} /></mesh>

      <mesh geometry={g.sleeveL}><Fabric colour={c("sleeves")} maps={maps} weave={shell} /></mesh>
      <mesh geometry={g.sleeveR}><Fabric colour={c("sleeves")} maps={maps} weave={shell} /></mesh>
      {g.cuffL && <mesh geometry={g.cuffL}><Fabric colour={c("rib")} maps={maps} weave={cuffWeave} /></mesh>}
      {g.cuffR && <mesh geometry={g.cuffR}><Fabric colour={c("rib")} maps={maps} weave={cuffWeave} /></mesh>}

      {g.hood && <mesh geometry={g.hood}><Fabric colour={c("hood")} maps={maps} /></mesh>}
      {g.rim && <mesh geometry={g.rim}><Fabric colour={c("hood")} maps={maps} /></mesh>}
      {hood && ([1, -1] as const).map((sd) => {
        const e = eyelet(sd), end = cordEnd(sd);
        return (
          <group key={sd}>
            <mesh geometry={sd === 1 ? g.cordL! : g.cordR!}><meshStandardMaterial color={c("drawcord")} roughness={0.85} /></mesh>
            <mesh position={e} rotation={[Math.PI / 2, 0, sd * 0.5]}><torusGeometry args={[0.0055, 0.0018, 8, 20]} /><Metal colour="#c9ccd2" /></mesh>
            <mesh position={[end.x, end.y - 0.009, end.z]}><cylinderGeometry args={[0.0042, 0.0038, 0.02, 10]} /><Metal colour="#c9ccd2" /></mesh>
          </group>
        );
      })}

      {g.zipTape && <mesh geometry={g.zipTape}><Fabric colour={c("zip")} maps={maps} weave="woven" /></mesh>}
      {g.zipTeeth && <mesh geometry={g.zipTeeth}><meshStandardMaterial color={c("zip")} roughness={0.35} metalness={0.7} map={teeth} side={THREE.DoubleSide} /></mesh>}
      {zipHead && (
        <group position={zipHead}>
          <mesh><boxGeometry args={[0.011, 0.014, 0.005]} /><Metal colour="#c9ccd2" /></mesh>
          <mesh position={[0, -0.016, 0.003]}><boxGeometry args={[0.007, 0.024, 0.002]} /><Metal colour="#c9ccd2" /></mesh>
        </group>
      )}
      {zipStop && <mesh position={zipStop}><boxGeometry args={[0.014, 0.006, 0.004]} /><Metal colour="#c9ccd2" /></mesh>}
      {g.kangaroo && <mesh geometry={g.kangaroo}><Fabric colour={c("pocket")} maps={maps} /></mesh>}
      {g.pocketEdge && <mesh geometry={g.pocketEdge}><meshStandardMaterial color={new THREE.Color(c("pocket")).multiplyScalar(0.55)} roughness={0.9} /></mesh>}
      {g.weltL && <mesh geometry={g.weltL}><Fabric colour={c("pocket")} maps={maps} weave={shell} /></mesh>}
      {g.weltR && <mesh geometry={g.weltR}><Fabric colour={c("pocket")} maps={maps} weave={shell} /></mesh>}

      {Object.entries(bands).map(([k, geo]) => <mesh key={k} geometry={geo}><Fabric colour={c(k.split(":")[1] as PanelId)} maps={maps} weave={shell} /></mesh>)}
      {prints.map((p) => <Print key={p.d.id} d={p.d} src={src(p.d)} build={p.build} />)}
      {drag && dragD && dragBuild && <ZoneDrag d={dragD} target={drag} build={dragBuild} />}
      {drag && dragD && handles && <DecoHandles d={dragD} target={drag} centre={handles.centre} corners={handles.corners} />}
    </group>
  );
}

/** Decoration wrapped round the beanie cuff. */
function CuffPatch({ d, src, radius, centreY }: { d: Decoration; src?: string; radius: number; centreY: number }) {
  const invalidate = useThree((s) => s.invalidate);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tex = useMemo(() => decorationTexture(d, src, invalidate, !!d.rotationDeg), [decorationTextureKey(d), src, invalidate]);
  useEffect(() => () => tex.dispose(), [tex]);
  const side = d.rotationDeg ? decorationExtentMm(d) : 0;
  const arc = Math.min(Math.PI * 0.95, mm(side || d.widthMm) / radius);
  const r = radius + (RAISED.has(d.method) ? 0.004 : 0.002);
  return (
    <mesh position={[0, centreY - mm(d.offsetYMm), 0]}>
      <cylinderGeometry args={[r, r, mm(side || d.heightMm), 32, 1, true, -arc / 2 + mm(d.offsetXMm) / radius, arc]} />
      <meshStandardMaterial key={STITCHED.has(d.method) ? "thread" : "ink"} map={tex} bumpMap={STITCHED.has(d.method) ? tex : null} bumpScale={3} transparent alphaTest={0.05} roughness={STITCHED.has(d.method) ? 0.6 : 0.9} polygonOffset polygonOffsetFactor={-4} />
    </mesh>
  );
}

function Beanie({ shape, config, artwork, maps }: { shape: BeanieShape; config: DesignConfig; artwork: ArtworkSources; maps: Record<Weave, THREE.Texture> }) {
  // Shown as worn: the knit stretches wider than its flat measure and sits lower.
  const r = mm(shape.widthMm) / Math.PI * 1.32;
  const h = mm(shape.heightMm) * 0.86;
  const cuff = mm(shape.cuffMm);
  const g = useGeo(() => buildBeanie(r, h, cuff), [r, h, cuff]);
  const onCuff = config.decorations.filter((x) => x.zoneId === "beanie-cuff");
  const k = 2.6; // enlarge so the beanie fills the frame like the tops do
  return (
    <group scale={k} position={[0, -0.3, 0]}>
      <mesh geometry={g.crown}><Fabric colour={panelColour(config, "body")} maps={maps} weave="rib" /></mesh>
      <mesh geometry={g.cuff}><Fabric colour={panelColour(config, "cuff")} maps={maps} weave="rib" /></mesh>
      {onCuff.map((d, i) => <CuffPatch key={d.id} d={d} src={d.artworkId ? artwork[d.artworkId] : undefined} radius={r + 0.009 + i * 0.0006} centreY={cuff / 2} />)}
    </group>
  );
}

/** Camera presets for the code-drawn garments, which are sized in metres. */
const PROCEDURAL_PRESETS: typeof VIEW_PRESETS = {
  front: { position: [0, 0.05, 1.65], target: [0, 0, 0] }, back: { position: [0, 0.05, -1.65], target: [0, 0, 0] },
  left: { position: [1.55, 0.1, 0.45], target: [0, 0, 0] }, right: { position: [-1.55, 0.1, 0.45], target: [0, 0, 0] },
  collar: { position: [0, 0.8, -1.2], target: [0, 0.25, 0] },
};

/** Per-model framing: how far the camera pulls back and how far its aim rises, so a hood stays in frame and a tee is not lost in the space. */
const FRAMING: Partial<Record<DesignConfig["styleId"], { pull: number; rise: number }>> = {
  hoodie: { pull: 1.13, rise: 0.05 },
  "t-shirt": { pull: 0.9, rise: 0 },
};
function framed(base: typeof VIEW_PRESETS, f?: { pull: number; rise: number }): typeof VIEW_PRESETS {
  if (!f) return base;
  return Object.fromEntries(Object.entries(base).map(([id, p]) => {
    if (id === "collar") return [id, p];
    const target: [number, number, number] = [p.target[0], p.target[1] + f.rise, p.target[2]];
    const position = p.position.map((v, i) => target[i] + (v + (i === 1 ? f.rise : 0) - target[i]) * f.pull) as [number, number, number];
    return [id, { position, target }];
  })) as typeof VIEW_PRESETS;
}

function Redraw({ signal }: { signal: unknown }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [signal, invalidate]);
  return null;
}

export interface Garment3DProps { config: DesignConfig; view: ViewId; artwork: ArtworkSources; onLost?: () => void; drag?: DragTarget | null; recentre?: number }

function ProceduralScene({ config, artwork, drag }: Garment3DProps) {
  const maps = useFabricMaps();
  const shape = resolveShape(CATALOGUE[config.styleId], config.variantId, config.layoutId);
  return (
    <>
      <hemisphereLight args={["#ffffff", "#a9adb8", 0.95]} />
      <directionalLight position={[1.6, 2.6, 3]} intensity={1.9} />
      <directionalLight position={[-2.2, 0.8, 2]} intensity={0.45} />
      <directionalLight position={[-1.8, 2.4, -3]} intensity={1.7} />
      <directionalLight position={[2.2, 0.6, -2]} intensity={0.4} />
      {shape.kind === "top" ? <Top shape={shape} config={config} artwork={artwork} maps={maps} drag={drag} /> : <Beanie shape={shape} config={config} artwork={artwork} maps={maps} />}
    </>
  );
}

/** Styles with a .glb use the asset pipeline; the rest keep the code-drawn garment. */
function Scene(props: Garment3DProps) {
  const asset = !!modelFor(props.config.styleId);
  // Only tops take placement drags on the model; the beanie is placed with the buttons.
  const placing = !!props.drag && resolveShape(CATALOGUE[props.config.styleId], props.config.variantId, props.config.layoutId).kind === "top";
  const presets = useMemo(() => (asset ? framed(VIEW_PRESETS, FRAMING[props.config.styleId]) : PROCEDURAL_PRESETS), [asset, props.config.styleId]);
  return (
    <>
      {asset ? (
        <Suspense fallback={null}>
          <StudioLighting />
          <GarmentModel config={props.config} artwork={props.artwork} drag={props.drag} />
        </Suspense>
      ) : <ProceduralScene {...props} />}
      <CameraRig view={props.view} presets={presets} placing={placing} recentre={props.recentre} />
      <Redraw signal={props.config} />
    </>
  );
}

export { clearGarmentAssets };

export default function Garment3D(props: Garment3DProps) {
  // Unmounting the canvas (switching to the 2D flat) also loses the context; only a loss while shown is a failure.
  const shown = useRef(true);
  useEffect(() => { shown.current = true; return () => { shown.current = false; }; }, []);
  return (
    <Canvas
      dpr={[1, 2]}
      frameloop="demand"
      flat
      shadows="soft"
      camera={{ fov: 30, position: VIEW_PRESETS.front.position, near: 0.1, far: 10 }}
      gl={{ antialias: true, powerPreference: "low-power" }}
      onCreated={({ gl }) => gl.domElement.addEventListener("webglcontextlost", () => { if (shown.current) props.onLost?.(); }, { once: true })}
      aria-label="3D garment preview. Drag to rotate."
      style={{ touchAction: "pan-y" }}
    >
      <Scene {...props} />
    </Canvas>
  );
}
