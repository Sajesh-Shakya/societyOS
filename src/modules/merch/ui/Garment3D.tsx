"use client";

/**
 * Procedural 3D garment. Loaded only through GarmentViewer (next/dynamic, ssr: false) so three.js never
 * reaches the server bundle or pages that do not show the designer.
 * Units are metres. The surfaces come from garment-geometry.ts, sized from the catalogue shape.
 */
import { OrbitControls } from "@react-three/drei";
import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { CATALOGUE, SLEEVE_BAND_OFFSET_MM, getLayout, resolveShape, type BeanieShape, type PanelId, type TopShape, type ViewId } from "../domain/catalogue";
import { buildBeanie, buildTop } from "./garment-geometry";
import { clampOffset, panelColour, topAligned, type Decoration, type DesignConfig } from "../domain/schema";
import { FONT_STACK, type ArtworkSources, type DragTarget } from "./shared";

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

function decorationTexture(d: Decoration, src: string | undefined, onReady: () => void): THREE.Texture {
  const w = 512;
  const h = Math.max(64, Math.round((w * d.heightMm) / d.widthMm));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (d.kind === "text" && d.text) {
    let size = h * 0.8;
    const font = () => `${d.font === "script" ? 400 : 800} ${size}px ${FONT_STACK[d.font]}`;
    ctx.font = font();
    const measured = ctx.measureText(d.text).width;
    if (measured > w * 0.94) size *= (w * 0.94) / measured;
    ctx.font = font();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = d.colour;
    ctx.fillText(d.text, w / 2, h / 2);
  } else if (src) {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(w / img.width, h / img.height);
      ctx.drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
      tex.needsUpdate = true;
      onReady();
    };
    img.src = src;
  } else {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 6;
    ctx.setLineDash([18, 12]);
    ctx.strokeRect(6, 6, w - 12, h - 12);
  }
  return tex;
}

const RAISED = new Set(["3d-puff", "puff-print", "chenille-patch"]);

function Print({ d, src, build }: { d: Decoration; src?: string; build: (lift: number) => THREE.BufferGeometry }) {
  const invalidate = useThree((s) => s.invalidate);
  const tex = useMemo(() => decorationTexture(d, src, invalidate), [d, src, invalidate]);
  useEffect(() => () => tex.dispose(), [tex]);
  const raised = RAISED.has(d.method);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { geo } = useGeo(() => ({ geo: build(raised ? 0.0055 : 0.003) }), [raised, build]);
  return (
    <mesh geometry={geo} renderOrder={2}>
      <meshStandardMaterial map={tex} transparent alphaTest={0.05} roughness={raised ? 0.75 : 0.95} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-4} />
    </mesh>
  );
}

/**
 * Invisible sheet over the active print zone. Dragging on it moves the decoration: the hit point's
 * UV is the position inside the zone, so the artwork follows the pointer across the curved surface.
 */
function ZoneDrag({ d, target, build }: { d: Decoration; target: DragTarget; build: (lift: number) => THREE.BufferGeometry }) {
  const controls = useThree((s) => s.controls) as { enabled: boolean } | null;
  const dragging = useRef(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { geo } = useGeo(() => ({ geo: build(0.006) }), [build]);
  const move = (e: ThreeEvent<PointerEvent>) => {
    if (!dragging.current || !e.uv) return;
    const { zone } = target;
    const cx = e.uv.x * zone.maxWidthMm, cy = (1 - e.uv.y) * zone.maxHeightMm;
    const o = clampOffset(zone, d, cx - zone.maxWidthMm / 2, topAligned(zone.id) ? cy - d.heightMm / 2 : cy - zone.maxHeightMm / 2);
    if (o.x !== d.offsetXMm || o.y !== d.offsetYMm) target.onMove(o.x, o.y);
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
    const fabricEnd = m.sleeveLen - m.cuff;
    (layout?.bands ?? []).forEach((b, i) => {
      const lift = Math.min(0.0024, 0.0008 + i * 0.001); // later bands sit clear of earlier ones so they never z-fight, and all stay under the artwork (3 mm)
      if (b.on !== "sleeves") out[`${i}:${b.panel}:body`] = m.loft(-b.y0 / 1000, Math.max(bodyEnd, -b.y1 / 1000), 4, lift);
      const t0 = Math.max(0, (b.y0 - SLEEVE_BAND_OFFSET_MM) / 1000), t1 = Math.min(fabricEnd, (b.y1 - SLEEVE_BAND_OFFSET_MM) / 1000);
      if (b.on !== "body" && !m.short && t1 > t0) {
        out[`${i}:${b.panel}:l`] = m.sleeve(1, t0, t1, 4, lift);
        out[`${i}:${b.panel}:r`] = m.sleeve(-1, t0, t1, 4, lift);
      }
    });
    if (layout?.sides) {
      out["s:side:l"] = m.arc(-0.215, bodyEnd, 24, 0, 0.36, 0.0012);
      out["s:side:r"] = m.arc(-0.215, bodyEnd, 24, Math.PI, 0.36, 0.0012);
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
    "centre-chest": onBody(1, 0, () => m.frontNeck - 0.11),
    "full-back": onBody(-1, 0, () => -0.102 - (hood ? 0.03 : 0)),
    "hood-collar": (d) => hood
      ? (lift: number) => m.hoodPatch(mm(d.widthMm), mm(d.heightMm), lift, mm(d.offsetXMm ?? 0), mm(d.offsetYMm ?? 0) - mm(zoneOf("hood-collar").maxHeightMm - d.heightMm) / 2)
      : onBody(-1, 0, (h) => -0.035 - mm(zoneOf("hood-collar").maxHeightMm) / 2 + h / 2)(d),
    "left-sleeve": onSleeve(1, zoneOf("left-sleeve").maxHeightMm),
    "right-sleeve": onSleeve(-1, zoneOf("right-sleeve").maxHeightMm),
  };
  const prints = useMemo(() => config.decorations.flatMap((d) => (place[d.zoneId] ? [{ d, build: place[d.zoneId](d) }] : [])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, config.decorations, hood]);
  const dragD = drag && config.decorations.find((d) => d.zoneId === drag.zone.id);
  const dragBuild = useMemo(() => (drag && place[drag.zone.id] ? place[drag.zone.id]({ widthMm: drag.zone.maxWidthMm, heightMm: drag.zone.maxHeightMm }) : null),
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
    </group>
  );
}

/** Decoration wrapped round the beanie cuff. */
function CuffPatch({ d, src, radius, centreY }: { d: Decoration; src?: string; radius: number; centreY: number }) {
  const invalidate = useThree((s) => s.invalidate);
  const tex = useMemo(() => decorationTexture(d, src, invalidate), [d, src, invalidate]);
  useEffect(() => () => tex.dispose(), [tex]);
  const arc = Math.min(Math.PI * 0.95, mm(d.widthMm) / radius);
  const r = radius + (RAISED.has(d.method) ? 0.004 : 0.002);
  return (
    <mesh position={[0, centreY - mm(d.offsetYMm), 0]}>
      <cylinderGeometry args={[r, r, mm(d.heightMm), 32, 1, true, -arc / 2 + mm(d.offsetXMm) / radius, arc]} />
      <meshStandardMaterial map={tex} transparent alphaTest={0.05} roughness={0.9} polygonOffset polygonOffsetFactor={-4} />
    </mesh>
  );
}

function Beanie({ shape, config, artwork, maps }: { shape: BeanieShape; config: DesignConfig; artwork: ArtworkSources; maps: Record<Weave, THREE.Texture> }) {
  // Shown as worn: the knit stretches wider than its flat measure and sits lower.
  const r = mm(shape.widthMm) / Math.PI * 1.32;
  const h = mm(shape.heightMm) * 0.86;
  const cuff = mm(shape.cuffMm);
  const g = useGeo(() => buildBeanie(r, h, cuff), [r, h, cuff]);
  const d = config.decorations.find((x) => x.zoneId === "beanie-cuff");
  const k = 2.6; // enlarge so the beanie fills the frame like the tops do
  return (
    <group scale={k} position={[0, -0.3, 0]}>
      <mesh geometry={g.crown}><Fabric colour={panelColour(config, "body")} maps={maps} weave="rib" /></mesh>
      <mesh geometry={g.cuff}><Fabric colour={panelColour(config, "cuff")} maps={maps} weave="rib" /></mesh>
      {d && <CuffPatch d={d} src={d.artworkId ? artwork[d.artworkId] : undefined} radius={r + 0.009} centreY={cuff / 2} />}
    </group>
  );
}

const CAMERA: Record<ViewId, [number, number, number]> = {
  front: [0, 0.05, 2.05], back: [0, 0.05, -2.05], left: [1.9, 0.1, 0.55], right: [-1.9, 0.1, 0.55], collar: [0, 0.8, -1.2],
};

function CameraRig({ view }: { view: ViewId }) {
  const { camera, invalidate } = useThree();
  const aspect = useThree((st) => st.size.width / Math.max(1, st.size.height));
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  useEffect(() => {
    // Pull back on portrait canvases so the sleeves stay in frame on phones.
    const k = view === "front" || view === "back" ? Math.max(1, 1.15 / aspect) : 1;
    const [x, y, z] = CAMERA[view];
    camera.position.set(x * k, y, z * k);
    controls.current?.target.set(0, view === "collar" ? 0.25 : 0, 0);
    controls.current?.update();
    invalidate();
  }, [view, camera, invalidate, aspect]);
  return <OrbitControls ref={controls} makeDefault enablePan={false} minDistance={0.8} maxDistance={3.6} minPolarAngle={0.5} maxPolarAngle={2.1} />;
}

function Redraw({ signal }: { signal: unknown }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [signal, invalidate]);
  return null;
}

export interface Garment3DProps { config: DesignConfig; view: ViewId; artwork: ArtworkSources; onLost?: () => void; drag?: DragTarget | null }

function Scene({ config, view, artwork, drag }: Garment3DProps) {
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
      <CameraRig view={view} />
      <Redraw signal={config} />
    </>
  );
}

export default function Garment3D(props: Garment3DProps) {
  // Unmounting the canvas (switching to the 2D flat) also loses the context; only a loss while shown is a failure.
  const shown = useRef(true);
  useEffect(() => { shown.current = true; return () => { shown.current = false; }; }, []);
  return (
    <Canvas
      dpr={[1, 2]}
      frameloop="demand"
      camera={{ fov: 30, position: CAMERA.front, near: 0.1, far: 10 }}
      gl={{ antialias: true, powerPreference: "low-power" }}
      onCreated={({ gl }) => gl.domElement.addEventListener("webglcontextlost", () => { if (shown.current) props.onLost?.(); }, { once: true })}
      aria-label="3D garment preview. Drag to rotate."
      style={{ touchAction: "pan-y" }}
    >
      <Scene {...props} />
    </Canvas>
  );
}
