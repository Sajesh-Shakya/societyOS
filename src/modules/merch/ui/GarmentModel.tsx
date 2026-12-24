"use client";

/**
 * Asset-driven garment: loads a .glb from /public/models, maps its named meshes to design panels,
 * paints layouts (bands, yoke, side panels) onto a canvas texture over the model's second UV set, and
 * projects logos and text as decals onto the mesh their print zone belongs to.
 * Model space: +z is the front, +x is the wearer's left, the high point shoulder is y = 0.5 and the hem y = -0.5.
 */
import { ContactShadows, Decal, Environment, OrbitControls, useEnvironment, useGLTF, useTexture } from "@react-three/drei";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { easing } from "maath";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { CATALOGUE, resolveShape, type PlacementZone, type ViewId, type ZoneId } from "../domain/catalogue";
import { MESH_PANEL, MODEL_URL, PIPING_MM, YOKE_MM, garmentState, modelFor, type GarmentState, type MeshName } from "../domain/garment-model";
import { decorationCentre, offsetForCentre, topAligned, type Decoration, type DesignConfig } from "../domain/schema";
import { STITCHED, decorationExtentMm, decorationTexture, decorationTextureKey } from "./decoration-texture";
import { DecoHandles, cornerOffsetsMm } from "./DecoHandles";
import type { ArtworkSources, DragTarget } from "./shared";

/** Every model is shown at this scale, so switching garments never changes the framing. */
const FIT = 0.8;
const LIFT = 0.03;
const TEX = 1024;

const ENV_URL = "/textures/studio_small_03_1k.hdr";
const GRAIN_URL = "/textures/cotton_normal.jpg";
/** Forgets failed (and loaded) model files, so the next 3D attempt fetches them again. */
export function clearGarmentAssets() {
  Object.values(MODEL_URL).forEach((url) => useGLTF.clear(url));
  useTexture.clear(GRAIN_URL);
  useEnvironment.clear({ files: ENV_URL });
}

type Preset = { position: [number, number, number]; target: [number, number, number] };
/**
 * Camera presets. "Left" and "right" are the wearer's left and right, as the print zones and tech pack name them,
 * and the collar preset looks at the back of the neck, where the hood/collar print zone is.
 */
export const VIEW_PRESETS: Record<ViewId, Preset> = {
  front: { position: [0, 0.1, 1.8], target: [0, 0.05, 0] },
  back: { position: [0, 0.1, -1.8], target: [0, 0.05, 0] },
  left: { position: [1.7, 0.1, 0.35], target: [0.3, 0.05, 0] },
  right: { position: [-1.7, 0.1, 0.35], target: [-0.3, 0.05, 0] },
  collar: { position: [0, 0.65, -1.1], target: [0, 0.45, 0] },
};

/** Orbit camera that eases to the chosen view over about half a second, on an arc around the garment. */
export function CameraRig({ view, presets = VIEW_PRESETS, placing = false, recentre = 0 }: { view: ViewId; presets?: Record<ViewId, Preset>; placing?: boolean; /** Bumped when a view button is pressed, so pressing the current view returns to it. */ recentre?: number }) {
  const invalidate = useThree((s) => s.invalidate);
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const goal = useRef<{ orbit: THREE.Spherical; target: THREE.Vector3; snap: boolean } | null>(null);
  const first = useRef(true);
  const orbited = useRef(false);
  const aspectRef = useRef(aspect);
  aspectRef.current = aspect;
  const frame = useCallback(() => {
    const aspect = aspectRef.current;
    const p = presets[view];
    // Pull back on portrait canvases so the sleeves stay in frame on phones.
    const k = view === "front" || view === "back" ? Math.max(1, 0.95 / aspect) : 1;
    const target = new THREE.Vector3(...p.target);
    const orbit = new THREE.Spherical().setFromVector3(new THREE.Vector3(...p.position).sub(target));
    orbit.radius *= k;
    goal.current = { orbit, target, snap: first.current };
    first.current = false;
    orbited.current = false;
    invalidate();
  }, [view, presets, invalidate]);
  useEffect(() => frame(), [frame, recentre]);
  // A resize refits the preset only while the user has not orbited away from it.
  const fitted = useRef(aspect);
  useEffect(() => {
    if (fitted.current === aspect) return;
    fitted.current = aspect;
    if (!orbited.current) frame();
  }, [aspect, frame]);
  const dom = useThree((s) => s.gl.domElement);
  // OrbitControls turns touch scrolling off on the element it listens to; keep vertical page scroll on phones.
  useEffect(() => {
    const el = dom.parentElement?.parentElement ?? dom;
    // While a print is being placed the canvas keeps the gesture, so a vertical drag moves the artwork.
    const action = placing ? "none" : "pan-y";
    const id = requestAnimationFrame(() => { el.style.touchAction = action; dom.style.touchAction = action; });
    return () => cancelAnimationFrame(id);
  }, [dom, placing]);
  useFrame((st, dt) => {
    const g = goal.current, c = controls.current;
    if (!g || !c) return;
    const now = new THREE.Spherical().setFromVector3(st.camera.position.clone().sub(c.target));
    // Take the short way round.
    now.theta = g.orbit.theta + Math.atan2(Math.sin(now.theta - g.orbit.theta), Math.cos(now.theta - g.orbit.theta));
    const step = Math.min(dt, 0.05);
    const moving = g.snap ? false : [easing.dampS(now, g.orbit, 0.11, step), easing.damp3(c.target, g.target, 0.11, step)].some(Boolean);
    if (!moving) {
      now.copy(g.orbit);
      c.target.copy(g.target);
      goal.current = null;
    }
    st.camera.position.setFromSpherical(now).add(c.target);
    c.update();
    st.invalidate();
  });
  return <OrbitControls ref={controls} makeDefault enablePan={false} minDistance={0.8} maxDistance={3.6} minPolarAngle={0.5} maxPolarAngle={2.1} onStart={() => { goal.current = null; orbited.current = true; }} />;
}

/** Soft studio wrap light, one overhead key with soft shadows, and a contact shadow under the garment. */
export function StudioLighting({ floorY = -0.5 * FIT + LIFT - 0.03 }: { floorY?: number }) {
  return (
    <>
      <Environment files={ENV_URL} environmentIntensity={0.22} environmentRotation={[0, Math.PI / 2, 0]} />
      <directionalLight position={[0.8, 3, 1.8]} intensity={0.75} castShadow shadow-mapSize={[1024, 1024]} shadow-radius={6} shadow-bias={-0.0005} shadow-normalBias={0.03}>
        <orthographicCamera attach="shadow-camera" args={[-1, 1, 1, -1, 0.1, 8]} />
      </directionalLight>
      <ContactShadows position={[0, floorY, 0]} scale={2.4} far={1.2} blur={2.8} opacity={0.32} resolution={512} />
    </>
  );
}

interface Metrics { uvBox: [number, number, number, number]; bodyHalf: number; /** Model units per millimetre down the garment. */ k: number; /** Model units per millimetre across it. */ kx: number }
type Facing = "front" | "back" | "left" | "right";
interface Frame { mesh: MeshName; facing: Facing; a: number; top: number; zc: number }

const FACING: Record<Facing, { dir: [number, number, number]; rot: [number, number, number] }> = {
  front: { dir: [0, 0, -1], rot: [0, 0, 0] },
  back: { dir: [0, 0, 1], rot: [0, Math.PI, 0] },
  left: { dir: [-1, 0, 0], rot: [0, Math.PI / 2, 0] },
  right: { dir: [1, 0, 0], rot: [0, -Math.PI / 2, 0] },
};

/** Model-space point for plane coordinates (a = across, as the viewer sees it; b = height). */
function planePoint(f: Frame, a: number, b: number, depth: number): THREE.Vector3 {
  if (f.facing === "front") return new THREE.Vector3(a, b, depth);
  if (f.facing === "back") return new THREE.Vector3(-a, b, -depth);
  if (f.facing === "left") return new THREE.Vector3(depth, b, f.zc - a);
  return new THREE.Vector3(-depth, b, f.zc + a);
}
function planeCoords(f: Frame, p: THREE.Vector3): [number, number] {
  if (f.facing === "front") return [p.x, p.y];
  if (f.facing === "back") return [-p.x, p.y];
  if (f.facing === "left") return [f.zc - p.z, p.y];
  return [p.z - f.zc, p.y];
}

const probe = new THREE.Raycaster();
const probeMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
/** Where a ray from outside the garment meets the mesh, in model space. */
function surfacePoint(geo: THREE.BufferGeometry, f: Frame, a: number, b: number): THREE.Vector3 {
  const from = planePoint(f, a, b, 3);
  probe.set(from, new THREE.Vector3(...FACING[f.facing].dir));
  const hit = probe.intersectObject(new THREE.Mesh(geo, probeMaterial), false)[0];
  if (hit) return hit.point;
  const box = geo.boundingBox ?? new THREE.Box3().setFromBufferAttribute(geo.getAttribute("position") as THREE.BufferAttribute);
  return planePoint(f, a, b, f.facing === "front" ? box.max.z : f.facing === "back" ? -box.min.z : f.facing === "left" ? box.max.x : -box.min.x);
}

/** Where each print zone sits on the model: its mesh, the side it is seen from, and its top-centre. */
function zoneFrame(zone: PlacementZone, geos: Partial<Record<MeshName, THREE.BufferGeometry>>, m: Metrics, shortSleeve: boolean): Frame | null {
  const { k, kx } = m;
  const h = zone.maxHeightMm * k;
  const id: ZoneId = zone.id;
  if (id === "right-chest") return { mesh: "body", facing: "front", a: -Math.min(95 * kx, m.bodyHalf * 0.5), top: 0.5 - 190 * k + h / 2, zc: 0 };
  if (id === "left-chest") return { mesh: "body", facing: "front", a: Math.min(95 * kx, m.bodyHalf * 0.5), top: 0.5 - 190 * k + h / 2, zc: 0 };
  if (id === "centre-chest") return { mesh: "body", facing: "front", a: 0, top: 0.5 - 190 * k, zc: 0 };
  if (id === "full-back") return { mesh: "body", facing: "back", a: 0, top: 0.5 - 110 * k, zc: 0 };
  if (id === "hood-collar") {
    if (geos.hood) return { mesh: "hood", facing: "back", a: 0, top: 0.5 + 60 * k + h, zc: 0 };
    // Directly below the collar seam: the highest point of the back body panel on the centre line.
    const pos = geos.body?.getAttribute("position");
    let seam = -Infinity;
    if (pos) for (let i = 0; i < pos.count; i++) if (pos.getZ(i) < 0 && Math.abs(pos.getX(i)) < 0.03) seam = Math.max(seam, pos.getY(i));
    return { mesh: "body", facing: "back", a: 0, top: (Number.isFinite(seam) ? seam : 0.5 - 35 * k) - 12 * k, zc: 0 };
  }
  if (id === "left-sleeve" || id === "right-sleeve") {
    const mesh: MeshName = id === "left-sleeve" ? "sleeve_left" : "sleeve_right";
    const geo = geos[mesh];
    if (!geo) return null;
    geo.computeBoundingBox();
    const box = geo.boundingBox!;
    const pos = geo.getAttribute("position");
    // A short sleeve is printed 25 mm above its hem, measured on the outer arm; a long one 120 mm below the shoulder seam.
    const reach = Math.max(Math.abs(box.min.x), Math.abs(box.max.x));
    let hem = Infinity;
    for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i)) > reach - 0.03) hem = Math.min(hem, pos.getY(i));
    const top = shortSleeve ? hem + 25 * k + h : Math.min(box.max.y - 120 * k, Math.max(box.min.y + h + 0.02, box.max.y - 0.06));
    // Centre the zone on the arm at the zone's mid height (sleeves hang slightly forward).
    let z = 0, n = 0;
    for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getY(i) - (top - h / 2)) < 0.04) { z += pos.getZ(i); n++; }
    return { mesh, facing: id === "left-sleeve" ? "left" : "right", a: 0, top, zc: n ? z / n : 0 };
  }
  return null;
}

function decalCentre(f: Frame, zone: PlacementZone, d: Pick<Decoration, "widthMm" | "heightMm" | "offsetXMm" | "offsetYMm">, k: number, kx: number): [number, number] {
  const a = f.a + (d.offsetXMm ?? 0) * kx;
  const b = topAligned(zone.id) ? f.top - ((d.offsetYMm ?? 0) + d.heightMm / 2) * k : f.top - (zone.maxHeightMm / 2 + (d.offsetYMm ?? 0)) * k;
  return [a, b];
}

function depthFor(f: Frame): number {
  return f.facing === "left" || f.facing === "right" ? 0.1 : 0.16;
}

function PrintDecal({ d, src, frame, zone, geo, k, kx }: { d: Decoration; src?: string; frame: Frame; zone: PlacementZone; geo: THREE.BufferGeometry; k: number; kx: number }) {
  const invalidate = useThree((s) => s.invalidate);
  // Keyed on what changes the pixels, so moving the artwork does not rebuild its texture.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tex = useMemo(() => decorationTexture(d, src, invalidate, true, kx / k), [decorationTextureKey(d), src, invalidate, kx, k]);
  useEffect(() => () => tex.dispose(), [tex]);
  const [a, b] = decalCentre(frame, zone, d, k, kx);
  const p = useMemo(() => surfacePoint(geo, frame, a, b), [geo, frame, a, b]);
  const size = decorationExtentMm(d, kx / k);
  const stitched = STITCHED.has(d.method);
  return (
    <Decal position={[p.x, p.y, p.z]} rotation={FACING[frame.facing].rot} scale={[size * kx, size * k, depthFor(frame)]} depthTest polygonOffsetFactor={-6} renderOrder={2}>
      <meshStandardMaterial key={STITCHED.has(d.method) ? "thread" : "ink"} map={tex} bumpMap={stitched ? tex : null} bumpScale={stitched ? 3 : 0} transparent alphaTest={0.05} roughness={stitched ? 0.6 : 0.9} metalness={0} polygonOffset polygonOffsetFactor={-6} polygonOffsetUnits={-40} />
    </Decal>
  );
}

/** Pale outline of the print zone being edited. */
/** Handles around the artwork being edited, following it over the cloth. */
function DecalHandles({ d, target, frame, geo, k, kx }: { d: Decoration; target: DragTarget; frame: Frame; geo: THREE.BufferGeometry; k: number; kx: number }) {
  const c = decorationCentre(target.zone, d);
  const at = (x: number, y: number) => surfacePoint(geo, frame, frame.a + (c.x + x) * kx, frame.top - (c.y + y) * k);
  const { centre, corners } = useMemo(() => ({ centre: at(0, 0), corners: cornerOffsetsMm(d).map(([x, y]) => at(x, y)) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [geo, frame, k, kx, c.x, c.y, d.widthMm, d.heightMm, d.rotationDeg]);
  return <DecoHandles d={d} target={target} centre={centre} corners={corners} />;
}

function ZoneDecal({ frame, zone, geo, k, kx }: { frame: Frame; zone: PlacementZone; geo: THREE.BufferGeometry; k: number; kx: number }) {
  const b = frame.top - (zone.maxHeightMm / 2) * k;
  const p = useMemo(() => surfacePoint(geo, frame, frame.a, b), [geo, frame, b]);
  return (
    <Decal position={[p.x, p.y, p.z]} rotation={FACING[frame.facing].rot} scale={[zone.maxWidthMm * kx, zone.maxHeightMm * k, depthFor(frame)]} depthTest polygonOffsetFactor={-8} renderOrder={3}>
      <meshBasicMaterial color="#ffffff" transparent opacity={0.16} depthWrite={false} polygonOffset polygonOffsetFactor={-8} polygonOffsetUnits={-60} />
    </Decal>
  );
}

/** Paints the layout for one fabric group. The canvas covers the model's second UV set: front on the left half, back mirrored on the right, height as v. */
function paintLayout(canvas: HTMLCanvasElement, base: string, group: "body" | "sleeves", s: GarmentState["stripesConfig"], m: Metrics) {
  const ctx = canvas.getContext("2d")!;
  const [x0, y0, x1, y1] = m.uvBox;
  const py = (mmBelowHps: number) => (1 - (0.5 - mmBelowHps * m.k - y0) / (y1 - y0)) * TEX;
  const px = (x: number) => ((x - x0) / (x1 - x0)) * 0.5 * TEX;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, TEX, TEX);
  if (s.sides && group === "body") {
    ctx.fillStyle = s.sides;
    const inner = px(m.bodyHalf * 0.74) - px(0);
    const top = py(235);
    // Left and right flanks of the front half, then the same on the mirrored back half.
    ctx.fillRect(0, top, px(0) - inner, TEX - top);
    ctx.fillRect(px(0) + inner, top, TEX / 2 - (px(0) + inner), TEX - top);
    ctx.fillRect(TEX / 2, top, TEX / 2 - (px(0) + inner), TEX - top);
    ctx.fillRect(TEX - (px(0) - inner), top, px(0) - inner, TEX - top);
  }
  if (s.yoke && group === "body") {
    ctx.fillStyle = s.yoke.colour;
    ctx.fillRect(0, 0, TEX, py(YOKE_MM));
    ctx.fillStyle = s.yoke.piping;
    ctx.fillRect(0, py(YOKE_MM - PIPING_MM / 2), TEX, py(YOKE_MM + PIPING_MM / 2) - py(YOKE_MM - PIPING_MM / 2));
  }
  for (const b of s.bands) {
    if (b.on !== "both" && b.on !== group) continue;
    ctx.fillStyle = b.colour;
    ctx.fillRect(0, py(b.y0), TEX, py(b.y1) - py(b.y0));
  }
}

function useLayoutTexture(base: string, group: "body" | "sleeves", stripes: GarmentState["stripesConfig"], m: Metrics): THREE.CanvasTexture {
  const tex = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = TEX;
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.channel = 1;
    t.anisotropy = 8;
    return t;
  }, []);
  useEffect(() => () => tex.dispose(), [tex]);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    paintLayout(tex.image as HTMLCanvasElement, base, group, stripes, m);
    tex.needsUpdate = true;
    invalidate();
  }, [tex, base, group, stripes, m, invalidate]);
  return tex;
}

const RIB = new Set<MeshName>(["cuffs", "hem", "collar", "collar_stand"]);

export function GarmentModel({ config, artwork, drag }: { config: DesignConfig; artwork: ArtworkSources; drag?: DragTarget | null }) {
  const spec = modelFor(config.styleId)!;
  const style = CATALOGUE[config.styleId];
  const gltf = useGLTF(spec.url);
  const grain = useTexture(GRAIN_URL);
  const state = useMemo(() => garmentState(config), [config]);
  // Same object until a band, yoke or side colour changes, so unrelated edits do not repaint the layout textures.
  const stripesKey = JSON.stringify(state.stripesConfig);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stripes = useMemo(() => state.stripesConfig, [stripesKey]);
  const shape = useMemo(() => resolveShape(style, config.variantId), [style, config.variantId]);

  const { parts, recut, geos, metrics, centre } = useMemo(() => {
    const parts: { name: MeshName; geometry: THREE.BufferGeometry; ao: THREE.Texture | null }[] = [];
    const box = new THREE.Box3();
    // A variant's cut (e.g. boxy) widens and shortens the base model about the shoulder line (y = 0.5).
    const sx = style.shape.kind === "top" && shape.kind === "top" ? shape.chestMm / style.shape.chestMm : 1;
    const sy = style.shape.kind === "top" && shape.kind === "top" ? shape.lengthMm / style.shape.lengthMm : 1;
    const recut = sx !== 1 || sy !== 1;
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || spec.hide.includes(mesh.name as MeshName)) return;
      const geometry = recut ? mesh.geometry.clone().translate(0, -0.5, 0).scale(sx, sy, 1).translate(0, 0.5, 0) : mesh.geometry;
      geometry.computeBoundingBox();
      box.union(geometry.boundingBox!);
      parts.push({ name: mesh.name as MeshName, geometry, ao: (mesh.material as THREE.MeshStandardMaterial).aoMap ?? null });
    });
    const extras = gltf.scene.userData as { uvBox?: [number, number, number, number]; bodyHalfWidth?: number };
    const bodyHalf = (extras.bodyHalfWidth ?? 0.28) * sx;
    // Models are one unit from high point shoulder to hem, so millimetres map through the body length.
    const lengthMm = shape.kind === "top" ? shape.lengthMm : 700;
    const chestMm = shape.kind === "top" ? shape.chestMm : 560;
    const uv = extras.uvBox;
    const uvBox: Metrics["uvBox"] = uv ? [uv[0] * sx, 0.5 + (uv[1] - 0.5) * sy, uv[2] * sx, 0.5 + (uv[3] - 0.5) * sy] : [box.min.x, box.min.y, box.max.x, box.max.y];
    const metrics: Metrics = { uvBox, bodyHalf, k: sy / lengthMm, kx: (bodyHalf * 2) / chestMm };
    const c = box.getCenter(new THREE.Vector3());
    return { parts, recut, geos: Object.fromEntries(parts.map((p) => [p.name, p.geometry])) as Partial<Record<MeshName, THREE.BufferGeometry>>, metrics, centre: [-c.x, 0, -c.z] as [number, number, number] };
  }, [gltf, spec.hide, style, shape]);
  useEffect(() => () => { if (recut) parts.forEach((p) => p.geometry.dispose()); }, [parts, recut]);

  useLayoutEffect(() => {
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
    grain.repeat.set(12, 12);
    grain.needsUpdate = true;
  }, [grain]);

  const bodyMap = useLayoutTexture(state.zoneColors.body, "body", stripes, metrics);
  const sleeveMap = useLayoutTexture(state.zoneColors.sleeve_left, "sleeves", stripes, metrics);

  const frames = useMemo(() => Object.fromEntries(style.zones.map((z) => [z.id, zoneFrame(z, geos, metrics, shape.kind === "top" && shape.sleeveMm < 400)])) as Partial<Record<ZoneId, Frame | null>>, [style, geos, metrics, shape]);
  const zoneOf = (id: string) => style.zones.find((z) => z.id === id);

  const controls = useThree((s) => s.controls) as { enabled: boolean } | null;
  // The decoration held by the pointer and where on it the press landed, so it does not jump to the pointer.
  const held = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const dragFrame = drag ? frames[drag.zone.id] : null;
  const pointerMm = (e: ThreeEvent<PointerEvent>, f: Frame): [number, number] => {
    const [a, b] = planeCoords(f, e.object.worldToLocal(e.point.clone()));
    return [(a - f.a) / metrics.kx, (f.top - b) / metrics.k];
  };
  const move = (e: ThreeEvent<PointerEvent>) => {
    const h = held.current;
    const d = h && state.decals.find((x) => x.id === h.id);
    if (!h || !d || !drag || !dragFrame) return;
    const [x, y] = pointerMm(e, dragFrame);
    const o = offsetForCentre(drag.zone, d, x - h.dx, y - h.dy);
    if (o.x !== d.offsetXMm || o.y !== d.offsetYMm) drag.onMove(o.x, o.y, d.id);
  };
  const down = (e: ThreeEvent<PointerEvent>) => {
    if (!drag || !dragFrame) return;
    // The body mesh holds both front and back: ignore a press on the side facing away from the zone.
    if (e.face && e.face.normal.dot(new THREE.Vector3(...FACING[dragFrame.facing].dir)) > 0) return;
    const [x, y] = pointerMm(e, dragFrame);
    // Only a press on artwork moves it (the one being edited first, then the topmost); anywhere else still orbits the camera.
    const inZone = state.decals.filter((d) => d.zoneId === drag.zone.id);
    const hit = [...inZone.filter((d) => d.id !== drag.id), ...inZone.filter((d) => d.id === drag.id)].reverse().find((d) => {
      const c = decorationCentre(drag.zone, d), reach = d.rotationDeg ? decorationExtentMm(d) / 2 : 0;
      return Math.abs(x - c.x) <= Math.max(reach, d.widthMm / 2) + 8 && Math.abs(y - c.y) <= Math.max(reach, d.heightMm / 2) + 8;
    });
    if (!hit) return;
    e.stopPropagation();
    const c = decorationCentre(drag.zone, hit);
    held.current = { id: hit.id, dx: x - c.x, dy: y - c.y };
    if (hit.id !== drag.id) drag.onSelect?.(hit.id);
    if (controls) controls.enabled = false;
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const end = (e: ThreeEvent<PointerEvent>) => {
    if (!held.current) return;
    held.current = null;
    if (controls) controls.enabled = true;
    (e.target as Element).releasePointerCapture?.(e.pointerId);
  };

  return (
    <group scale={FIT} position={[centre[0] * FIT, LIFT, centre[2] * FIT]} name="garment">
      {parts.map(({ name, geometry, ao }) => {
        const isDragMesh = !!dragFrame && dragFrame.mesh === name;
        const handlers = isDragMesh ? { onPointerDown: down, onPointerMove: move, onPointerUp: end, onPointerCancel: end } : {};
        // Under a stand collar the crew neckband is part of the body.
        const map = name === "body" || (name === "collar" && geos.collar_stand) ? bodyMap : name === "sleeve_left" || name === "sleeve_right" ? sleeveMap : null;
        const metal = name === "zipper_pull";
        return (
          <mesh key={name} name={name} geometry={geometry} castShadow receiveShadow {...handlers}>
            <meshStandardMaterial
              color={metal ? "#c9ccd1" : map ? "#ffffff" : state.zoneColors[name as keyof typeof MESH_PANEL]}
              map={map}
              roughness={metal ? 0.35 : RIB.has(name) ? 0.92 : 0.88}
              metalness={metal ? 0.8 : 0}
              normalMap={metal ? null : grain}
              normalScale={[0.35, 0.35]}
              aoMap={ao}
              aoMapIntensity={1}
              side={THREE.DoubleSide}
            />
            {state.decals.map((d) => {
              const f = frames[d.zoneId], zone = zoneOf(d.zoneId);
              if (!f || !zone || f.mesh !== name) return null;
              const src = d.artworkId ? artwork[d.artworkId] : undefined;
              return <PrintDecal key={d.id} d={d} src={src} frame={f} zone={zone} geo={geometry} k={metrics.k} kx={metrics.kx} />;
            })}
            {isDragMesh && drag && state.decals.filter((d) => d.id === drag.id).map((d) => <DecalHandles key={d.id} d={d} target={drag} frame={dragFrame} geo={geometry} k={metrics.k} kx={metrics.kx} />)}
            {isDragMesh && drag && <ZoneDecal frame={dragFrame} zone={drag.zone} geo={geometry} k={metrics.k} kx={metrics.kx} />}
          </mesh>
        );
      })}
    </group>
  );
}

