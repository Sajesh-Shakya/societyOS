"use client";

/**
 * Procedural 3D garment. Loaded only through GarmentViewer (next/dynamic, ssr: false) so three.js never
 * reaches the server bundle or pages that do not show the designer.
 * Units are metres. The garment is built from lathe/cylinder primitives sized from the catalogue shape.
 */
import { OrbitControls } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { CATALOGUE, resolveShape, type BeanieShape, type PanelId, type TopShape, type ViewId } from "../domain/catalogue";
import { panelColour, type Decoration, type DesignConfig } from "../domain/schema";
import { FONT_STACK, type ArtworkSources } from "./shared";

const DEPTH = 0.46; // torso front-to-back squash
const mm = (v: number) => v / 1000;

function useFabricMaps() {
  return useMemo(() => {
    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        // Woven/knit look: fine cross-hatch plus deterministic noise.
        const weave = ((x % 4 < 2 ? 1 : 0) + (y % 4 < 2 ? 1 : 0)) * 14;
        const noise = ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1) * 22;
        const v = 190 + weave + noise;
        const i = (y * size + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(14, 14);
    return tex;
  }, []);
}

function Fabric({ colour, bump, shiny = false }: { colour: string; bump: THREE.Texture; shiny?: boolean }) {
  return <meshStandardMaterial color={colour} roughness={shiny ? 0.45 : 0.92} metalness={shiny ? 0.35 : 0} bumpMap={bump} bumpScale={shiny ? 0 : 0.6} roughnessMap={shiny ? null : bump} side={THREE.DoubleSide} />;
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

/** A decoration wrapped on an elliptical tube (torso, sleeve, hood) so it follows the surface. */
function CurvedPatch({ d, src, radius, depth = 1, centreY, facing, raised }: { d: Decoration; src?: string; radius: number; depth?: number; centreY: number; facing: number; raised: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  const tex = useMemo(() => decorationTexture(d, src, invalidate), [d, src, invalidate]);
  useEffect(() => () => tex.dispose(), [tex]);
  const arc = Math.min(Math.PI * 0.95, mm(d.widthMm) / radius);
  const r = radius + (raised ? 0.006 : 0.003);
  return (
    <mesh position={[0, centreY, 0]} scale={[1, 1, depth]} rotation={[0, facing, 0]}>
      <cylinderGeometry args={[r, r, mm(d.heightMm), 32, 1, true, -arc / 2, arc]} />
      <meshStandardMaterial map={tex} transparent alphaTest={0.05} roughness={raised ? 0.75 : 0.95} polygonOffset polygonOffsetFactor={-4} />
    </mesh>
  );
}

function Band({ radius, depth, y, height, colour, bump, taper = 1 }: { radius: number; depth: number; y: number; height: number; colour: string; bump: THREE.Texture; taper?: number }) {
  return (
    <mesh position={[0, y, 0]} scale={[1, 1, depth]}>
      <cylinderGeometry args={[radius, radius * taper, height, 48, 1, true]} />
      <Fabric colour={colour} bump={bump} />
    </mesh>
  );
}

function Strip({ radius, y, height, width, colour, facing = 0, lift = 0.004, shiny = false, bump }: { radius: number; y: number; height: number; width: number; colour: string; facing?: number; lift?: number; shiny?: boolean; bump: THREE.Texture }) {
  const arc = width / radius;
  return (
    <mesh position={[0, y, 0]} scale={[1, 1, DEPTH]} rotation={[0, facing, 0]}>
      <cylinderGeometry args={[radius + lift, radius + lift, height, 12, 1, true, -arc / 2, arc]} />
      <Fabric colour={colour} bump={bump} shiny={shiny} />
    </mesh>
  );
}

const RAISED = new Set(["3d-puff", "puff-print", "chenille-patch"]);

function Top({ shape, config, artwork, bump }: { shape: TopShape; config: DesignConfig; artwork: ArtworkSources; bump: THREE.Texture }) {
  const c = (p: PanelId) => panelColour(config, p);
  const a = mm(shape.chestMm) / 2;
  const L = mm(shape.lengthMm);
  const rib = shape.hem === "plain" ? 0 : 0.055;
  const neckR = 0.085;
  const torso = useMemo(() => {
    const pts = [
      new THREE.Vector2(neckR, 0), new THREE.Vector2(a * 0.62, -0.012), new THREE.Vector2(a * 0.9, -0.05),
      new THREE.Vector2(a, -0.13), new THREE.Vector2(a, -(L - rib) * 0.6), new THREE.Vector2(a * 0.985, -(L - rib)),
    ];
    return new THREE.LatheGeometry(pts, 64);
  }, [a, L, rib]);
  const yoke = useMemo(() => new THREE.LatheGeometry([
    new THREE.Vector2(neckR + 0.001, 0.001), new THREE.Vector2(a * 0.62 + 0.002, -0.011), new THREE.Vector2(a * 0.9 + 0.002, -0.049),
    new THREE.Vector2(a + 0.002, -0.13), new THREE.Vector2(a + 0.002, -0.21),
  ], 64), [a]);
  useEffect(() => () => { torso.dispose(); yoke.dispose(); }, [torso, yoke]);

  const sleeveLen = mm(shape.sleeveMm);
  const short = shape.sleeveMm < 350;
  const sleeveTop = 0.115;
  const sleeveEnd = short ? 0.095 : 0.062;
  const cuff = shape.cuffs === "plain" ? 0 : 0.05;
  const angle = short ? 0.95 : 0.5;
  const zipLen = shape.opening === "quarter" ? 0.25 : L - rib - 0.01;
  const deco = (zone: string) => config.decorations.find((d) => d.zoneId === zone);
  const src = (d?: Decoration) => (d?.artworkId ? artwork[d.artworkId] : undefined);
  const lc = deco("left-chest"), cc = deco("centre-chest"), fb = deco("full-back"), hc = deco("hood-collar");
  const lcOffset = Math.asin(Math.min(0.9, 0.095 / a));

  return (
    <group position={[0, L / 2 + 0.04, 0]}>
      <mesh geometry={torso} scale={[1, 1, DEPTH]}><Fabric colour={c("body")} bump={bump} /></mesh>
      {shape.colourBlock && (
        <>
          <mesh geometry={yoke} scale={[1, 1, DEPTH]}><Fabric colour={c("yoke")} bump={bump} /></mesh>
          <Band radius={a + 0.004} depth={DEPTH} y={-0.215} height={0.012} colour={c("piping")} bump={bump} />
        </>
      )}
      {rib > 0 && <Band radius={a * 0.985} depth={DEPTH} y={-(L - rib / 2)} height={rib} colour={c("rib")} bump={bump} taper={0.94} />}
      {rib > 0 && shape.hem === "rib" && config.styleId === "jacket" && <Band radius={a * 0.975 + 0.003} depth={DEPTH} y={-(L - rib / 2)} height={0.012} colour={c("piping")} bump={bump} />}

      {[1, -1].map((side) => (
        <group key={side} position={[side * a * 0.9, -0.06, 0]} rotation={[0, 0, side * angle]}>
          <mesh position={[0, -(sleeveLen - cuff) / 2, 0]} scale={[1, 1, 0.82]}>
            <cylinderGeometry args={[sleeveTop, sleeveEnd, sleeveLen - cuff, 32, 1, true]} />
            <Fabric colour={c("sleeves")} bump={bump} />
          </mesh>
          <mesh position={[0, 0.005, 0]} scale={[1, 0.55, 0.82]}>
            <sphereGeometry args={[sleeveTop, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <Fabric colour={c("sleeves")} bump={bump} />
          </mesh>
          {cuff > 0 && (
            <mesh position={[0, -(sleeveLen - cuff / 2), 0]} scale={[1, 1, 0.82]}>
              <cylinderGeometry args={[sleeveEnd, sleeveEnd * 0.9, cuff, 32, 1, true]} />
              <Fabric colour={c("rib")} bump={bump} />
            </mesh>
          )}
          {(() => {
            const d = deco(side === 1 ? "left-sleeve" : "right-sleeve");
            if (!d) return null;
            const y = -Math.min(sleeveLen - cuff - mm(d.heightMm) / 2 - 0.01, 0.12 + mm(d.heightMm) / 2);
            return <CurvedPatch d={d} src={src(d)} radius={(sleeveTop + sleeveEnd) / 2 + 0.012} depth={0.82} centreY={y} facing={side * (Math.PI / 2)} raised={RAISED.has(d.method)} />;
          })()}
        </group>
      ))}

      {shape.neck === "hood" ? (
        <>
          <mesh position={[0, 0.07, -0.075]} scale={[1, 1.15, 0.95]} rotation={[0.25, 0, 0]}>
            <sphereGeometry args={[0.15, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.72]} />
            <Fabric colour={c("hood")} bump={bump} />
          </mesh>
          <mesh position={[0, 0.0, 0]} scale={[1, 1, 0.75]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[neckR + 0.012, 0.022, 12, 40]} />
            <Fabric colour={c("hood")} bump={bump} />
          </mesh>
          {[1, -1].map((s) => (
            <mesh key={s} position={[s * 0.035, -0.11, a * DEPTH * 0.62 + 0.03]} rotation={[0.12, 0, s * 0.05]}>
              <cylinderGeometry args={[0.004, 0.004, 0.2, 8]} />
              <meshStandardMaterial color={c("drawcord")} roughness={0.8} />
            </mesh>
          ))}
          {hc && (
            <group position={[0, 0.07, -0.075]} rotation={[0.25, 0, 0]}>
              <CurvedPatch d={hc} src={src(hc)} radius={0.152} depth={0.95} centreY={0.02} facing={Math.PI} raised={RAISED.has(hc.method)} />
            </group>
          )}
        </>
      ) : (
        <>
          <mesh position={[0, shape.neck === "crew" ? 0.004 : 0.03, 0]} scale={[1, 1, 0.8]}>
            <cylinderGeometry args={shape.neck === "crew" ? [neckR - 0.004, neckR + 0.006, 0.02, 40, 1, true] : shape.neck === "snap-collar" ? [neckR + 0.03, neckR + 0.004, 0.06, 40, 1, true] : [neckR - 0.006, neckR + 0.004, 0.07, 40, 1, true]} />
            <Fabric colour={c(shape.neck === "crew" ? "rib" : "collar")} bump={bump} />
          </mesh>
          {hc && <CurvedPatch d={hc} src={src(hc)} radius={a * 0.8} depth={DEPTH} centreY={-0.06 - mm(hc.heightMm) / 2} facing={Math.PI} raised={RAISED.has(hc.method)} />}
        </>
      )}

      {shape.opening !== "none" && <Strip radius={a} y={-zipLen / 2 + (shape.neck === "crew" ? 0 : 0.03)} height={zipLen + (shape.neck === "crew" ? 0 : 0.06)} width={0.014} colour={c("zip")} shiny bump={bump} />}
      {shape.pocket === "kangaroo" && <Strip radius={a} y={-(L - rib) + 0.115} height={0.19} width={a * 1.15} colour={c("pocket")} lift={0.006} bump={bump} />}
      {shape.pocket === "welt" && [1, -1].map((s) => (
        <group key={s} rotation={[0, 0, s * 0.18]}>
          <Strip radius={a} y={-(L - rib) + 0.16} height={0.14} width={0.016} colour={c("pocket")} facing={s * 0.62} bump={bump} />
        </group>
      ))}

      {lc && <CurvedPatch d={lc} src={src(lc)} radius={a} depth={DEPTH} centreY={-0.19} facing={lcOffset} raised={RAISED.has(lc.method)} />}
      {cc && <CurvedPatch d={cc} src={src(cc)} radius={a} depth={DEPTH} centreY={-0.11 - mm(cc.heightMm) / 2 - (shape.neck === "hood" ? 0.04 : 0)} facing={0} raised={RAISED.has(cc.method)} />}
      {fb && <CurvedPatch d={fb} src={src(fb)} radius={a} depth={DEPTH} centreY={-0.09 - mm(fb.heightMm) / 2 - (shape.neck === "hood" ? 0.07 : 0)} facing={Math.PI} raised={RAISED.has(fb.method)} />}
    </group>
  );
}

function Beanie({ shape, config, artwork, bump }: { shape: BeanieShape; config: DesignConfig; artwork: ArtworkSources; bump: THREE.Texture }) {
  const r = mm(shape.widthMm) / Math.PI * 1.05;
  const h = mm(shape.heightMm);
  const cuff = mm(shape.cuffMm);
  const d = config.decorations.find((x) => x.zoneId === "beanie-cuff");
  const k = 2.6; // enlarge so the beanie fills the frame like the tops do
  return (
    <group scale={k} position={[0, -0.06, 0]}>
      <mesh position={[0, cuff, 0]} scale={[1, (h - cuff) / r, 1]}>
        <sphereGeometry args={[r, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <Fabric colour={panelColour(config, "body")} bump={bump} />
      </mesh>
      <mesh position={[0, cuff / 2, 0]}>
        <cylinderGeometry args={[r + 0.006, r + 0.006, cuff, 48, 1, true]} />
        <Fabric colour={panelColour(config, "cuff")} bump={bump} />
      </mesh>
      {d && <CurvedPatch d={d} src={d.artworkId ? artwork[d.artworkId] : undefined} radius={r + 0.007} centreY={cuff / 2} facing={0} raised={RAISED.has(d.method)} />}
    </group>
  );
}

const CAMERA: Record<ViewId, [number, number, number]> = {
  front: [0, 0.05, 1.75], back: [0, 0.05, -1.75], left: [1.75, 0.05, 0.25], right: [-1.75, 0.05, 0.25], collar: [0, 0.75, -1.15],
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
  return <OrbitControls ref={controls} enablePan={false} minDistance={0.8} maxDistance={3.2} minPolarAngle={0.5} maxPolarAngle={2.1} />;
}

function Redraw({ signal }: { signal: unknown }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [signal, invalidate]);
  return null;
}

export interface Garment3DProps { config: DesignConfig; view: ViewId; artwork: ArtworkSources; onLost?: () => void }

function Scene({ config, view, artwork }: Garment3DProps) {
  const bump = useFabricMaps();
  const shape = resolveShape(CATALOGUE[config.styleId], config.variantId);
  return (
    <>
      <hemisphereLight args={["#ffffff", "#b9bcc6", 1.15]} />
      <directionalLight position={[2, 3, 3]} intensity={1.6} />
      <directionalLight position={[-2.5, 1.5, -3]} intensity={1.1} />
      <directionalLight position={[0, -2, 1]} intensity={0.25} />
      {shape.kind === "top" ? <Top shape={shape} config={config} artwork={artwork} bump={bump} /> : <Beanie shape={shape} config={config} artwork={artwork} bump={bump} />}
      <CameraRig view={view} />
      <Redraw signal={config} />
    </>
  );
}

export default function Garment3D(props: Garment3DProps) {
  return (
    <Canvas
      dpr={[1, 2]}
      frameloop="demand"
      camera={{ fov: 30, position: CAMERA.front, near: 0.1, far: 10 }}
      gl={{ antialias: true, powerPreference: "low-power" }}
      onCreated={({ gl }) => gl.domElement.addEventListener("webglcontextlost", () => props.onLost?.(), { once: true })}
      aria-label="3D garment preview. Drag to rotate."
      style={{ touchAction: "pan-y" }}
    >
      <Scene {...props} />
    </Canvas>
  );
}
