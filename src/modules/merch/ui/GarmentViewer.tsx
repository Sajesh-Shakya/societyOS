"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useState, type ReactNode } from "react";
import type { ViewId } from "../domain/catalogue";
import type { FlatView } from "../domain/flats";
import type { DesignConfig } from "../domain/schema";
import { FlatSvg } from "./FlatSvg";
import { cx, type ArtworkSources, type DragTarget } from "./shared";

// three.js + R3F are fetched only in the browser, only when 3D is actually shown.
const Garment3D = dynamic(() => import("./Garment3D"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-sm text-mute">Loading 3D preview…</div>,
});

class Boundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

const VIEWS: { id: ViewId; label: string }[] = [
  { id: "front", label: "Front" }, { id: "back", label: "Back" }, { id: "left", label: "Left sleeve" }, { id: "right", label: "Right sleeve" }, { id: "collar", label: "Collar" },
];
const flatViewFor = (v: ViewId): FlatView => (v === "collar" ? "back" : v);

interface Props { config: DesignConfig; artwork: ArtworkSources; view: ViewId; onView: (v: ViewId) => void; activeZone?: string | null; className?: string; drag?: DragTarget | null }

/** 3D preview with camera presets, and the 2D flat as an explicit toggle and automatic low-GPU fallback. */
export function GarmentViewer({ config, artwork, view, onView, activeZone, className, drag = null }: Props) {
  const [mode, setMode] = useState<"3d" | "2d">("2d");
  const [gpu, setGpu] = useState<boolean | null>(null);
  useEffect(() => {
    const ok = webglAvailable() && !new URLSearchParams(window.location.search).has("flat");
    setGpu(ok);
    setMode(ok ? "3d" : "2d");
  }, []);
  const [assetError, setAssetError] = useState(false);
  const [recentre, setRecentre] = useState(0);
  const fail = () => {
    setGpu(false);
    setMode("2d");
  };
  // A model file that failed to load is not a missing GPU: fall back to the flat and let 3D be tried again.
  const assetFail = () => {
    setAssetError(true);
    setMode("2d");
  };
  const show = (m: "3d" | "2d") => {
    if (m === "3d" && assetError) {
      void import("./Garment3D").then((g) => { g.clearGarmentAssets(); setAssetError(false); setMode("3d"); });
      return;
    }
    setMode(m);
  };
  return (
    <div className={cx("flex flex-col", className)}>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-[4px] border border-line bg-gradient-to-b from-white to-wash" data-viewer-mode={mode}>
        {mode === "3d" ? (
          <Boundary onError={assetFail}>
            <Garment3D config={config} view={view} artwork={artwork} onLost={fail} drag={drag} recentre={recentre} />
          </Boundary>
        ) : (
          <FlatSvg config={config} view={flatViewFor(view)} artwork={artwork} activeZone={activeZone} drag={drag} className="h-full w-full p-3" />
        )}
        <div className="absolute right-2 top-2 flex rounded-[3px] border border-line bg-card p-0.5 text-xs font-semibold shadow-sm">
          {(["3d", "2d"] as const).map((m) => (
            <button key={m} type="button" disabled={m === "3d" && gpu === false} aria-pressed={mode === m} onClick={() => show(m)}
              className={cx("min-h-[36px] rounded-[3px] px-3 disabled:opacity-40", mode === m ? "bg-accent text-white" : "text-ink")}>
              {m === "3d" ? "3D" : "2D flat"}
            </button>
          ))}
        </div>
        {gpu === false && <p className="absolute bottom-2 left-2 rounded-[3px] bg-card/90 px-2 py-1 text-[11px] text-mute">3D is unavailable on this device, showing the 2D flat.</p>}
        {gpu !== false && assetError && mode === "2d" && <p role="status" className="absolute bottom-2 left-2 rounded-[3px] bg-card/90 px-2 py-1 text-[11px] text-mute">The 3D model did not load, showing the 2D flat. Press 3D to try again.</p>}
      </div>
      <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Camera view">
        {VIEWS.filter((v) => config.styleId !== "beanie" || v.id === "front" || v.id === "back").map((v) => (
          <button key={v.id} type="button" role="tab" aria-selected={view === v.id} onClick={() => { onView(v.id); setRecentre((n) => n + 1); }}
            className={cx("min-h-[40px] shrink-0 rounded-full border px-3.5 text-xs font-semibold", view === v.id ? "border-accent bg-accent text-white" : "border-line bg-card text-ink hover:bg-wash")}>
            {v.label}
          </button>
        ))}
      </div>
    </div>
  );
}
