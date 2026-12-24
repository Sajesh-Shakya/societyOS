"use client";

import { Html, Line } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import * as THREE from "three";
import { zoneMaxSize, type Decoration } from "../domain/schema";
import type { DragTarget } from "./shared";

/** Corners of the artwork's box (top-left, top-right, bottom-right, bottom-left as viewed), mm from its centre, turned with it and padded outwards. */
export function cornerOffsetsMm(d: Pick<Decoration, "widthMm" | "heightMm" | "rotationDeg">, pad = 10): [number, number][] {
  const w = d.widthMm / 2 + pad, h = d.heightMm / 2 + pad, t = (d.rotationDeg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  return ([[-w, -h], [w, -h], [w, h], [-w, h]] as const).map(([x, y]) => [x * c - y * s, x * s + y * c]);
}

const ICON = {
  resize: "M4 4h6M4 4v6M4 4l12 12M16 16h-6M16 16v-6",
  rotate: "M15.5 8A6 6 0 1 0 16 11M15.5 3.5V8H11",
  remove: "M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10",
};
const handle = "grid h-8 w-8 touch-none place-items-center rounded-full border border-ink/40 bg-white text-ink shadow-md hover:bg-wash";

/**
 * Handles drawn over the artwork being edited: resize at the top-left, rotate at the top-right and bottom-left,
 * remove at the bottom-right. `corners` and `centre` are in the parent object's space.
 */
export function DecoHandles({ d, target, corners, centre }: { d: Decoration; target: DragTarget; corners: THREE.Vector3[]; centre: THREE.Vector3 }) {
  const camera = useThree((s) => s.camera);
  const dom = useThree((s) => s.gl.domElement);
  const anchor = useRef<THREE.Group>(null);
  const start = useRef<{ x: number; y: number; cx: number; cy: number; d: Decoration } | null>(null);
  const max = zoneMaxSize(target.zone);

  const down = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!anchor.current) return;
    e.stopPropagation();
    e.preventDefault();
    const p = anchor.current.getWorldPosition(new THREE.Vector3()).project(camera);
    const r = dom.getBoundingClientRect();
    start.current = { x: e.clientX, y: e.clientY, cx: r.left + ((p.x + 1) / 2) * r.width, cy: r.top + ((1 - p.y) / 2) * r.height, d };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const up = (e: ReactPointerEvent<HTMLButtonElement>) => {
    start.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const resize = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const s = start.current;
    if (!s) return;
    const from = Math.hypot(s.x - s.cx, s.y - s.cy), to = Math.hypot(e.clientX - s.cx, e.clientY - s.cy);
    if (from < 4) return;
    // One factor for both sides, held inside the smallest and largest size the placement takes.
    const k = Math.min(max.widthMm / s.d.widthMm, max.heightMm / s.d.heightMm, Math.max(10 / s.d.widthMm, 10 / s.d.heightMm, to / from));
    const widthMm = Math.round(s.d.widthMm * k), heightMm = Math.round(s.d.heightMm * k);
    if (widthMm !== d.widthMm || heightMm !== d.heightMm) target.onChange?.({ widthMm, heightMm });
  };
  const rotate = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const s = start.current;
    if (!s) return;
    const turn = Math.atan2(e.clientY - s.cy, e.clientX - s.cx) - Math.atan2(s.y - s.cy, s.x - s.cx);
    let deg = Math.round(s.d.rotationDeg + (turn * 180) / Math.PI);
    deg = ((((deg + 180) % 360) + 360) % 360) - 180;
    // Settle on the straight angles when close to them.
    for (const snap of [-180, -90, 0, 90, 180]) if (Math.abs(deg - snap) <= 3) deg = snap;
    if (deg === -180) deg = 180;
    if (deg !== d.rotationDeg) target.onChange?.({ rotationDeg: deg });
  };
  const button = (at: THREE.Vector3, name: string, icon: keyof typeof ICON, move?: (e: ReactPointerEvent<HTMLButtonElement>) => void, click?: () => void) => (
    <Html position={at} center zIndexRange={[15, 0]}>
      <button type="button" aria-label={name} title={name} className={handle} style={{ cursor: icon === "resize" ? "nwse-resize" : icon === "rotate" ? "grab" : "pointer" }}
        onPointerDown={move ? down : (e) => e.stopPropagation()} onPointerMove={move} onPointerUp={move ? up : undefined} onPointerCancel={move ? up : undefined} onClick={click}>
        <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICON[icon]} /></svg>
      </button>
    </Html>
  );
  return (
    <group>
      <group ref={anchor} position={centre} />
      <Line points={[...corners, corners[0]]} color="#ffffff" lineWidth={1.5} dashed dashSize={0.012} gapSize={0.008} depthTest={false} renderOrder={5} transparent />
      {button(corners[0], "Drag to resize", "resize", resize)}
      {button(corners[1], "Drag to rotate", "rotate", rotate)}
      {button(corners[3], "Drag to rotate", "rotate", rotate)}
      {target.onRemove && button(corners[2], "Remove", "remove", undefined, target.onRemove)}
    </group>
  );
}
