"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CATALOGUE, SIZES, STYLES, designPanels, isOneSize, layoutsFor, type PanelId, type Size, type StyleId, type ViewId, type ZoneId } from "../domain/catalogue";
import { PALETTES, contrastInk, nearestPantone, normaliseHex, stockColour } from "../domain/colour";
import { METHODS, METHOD_IDS, PERSONALISE_UNIT_PENCE } from "../domain/decoration";
import { parseRoster } from "../domain/roster";
import { formatGbp, suggestCampaignTiers } from "../domain/pricing";
import { DECORATIONS_MAX, FONT_IDS, ROSTER_MAX, clampOffset, defaultDesignConfig, panelColour, personalisedConfig, rosterGaps, rosterUnits, topAligned, type Decoration, type DesignConfig, type RosterRow } from "../domain/schema";
import { buildSizeChart, cmToIn, inToCm, sizeLabel, sizesFor } from "../domain/sizing";
import { FlatSvg } from "./FlatSvg";
import { GarmentViewer } from "./GarmentViewer";
import { FONT_LABEL, btnGhost, btnPrimary, card, cx, input, label, postJson, type ArtworkSources } from "./shared";

const TABS = ["Style", "Colours", "Decoration", "Team sheet", "Fabric & trims", "Sizes"] as const;
const PERSONALISE_LABEL = { none: "Same on every garment", name: "Each person's name", number: "Each person's number" } as const;
type Tab = (typeof TABS)[number];
const KEYS = "merch.editKeys";

const readKeys = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(KEYS) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
};

const blobToDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(new Error("Could not read the file"));
  r.readAsDataURL(blob);
});

/** Rasterises a rendered flat <svg> to a PNG data URL for the saved preview snapshot. */
async function snapshot(svg: SVGSVGElement | null): Promise<string | undefined> {
  if (!svg) return undefined;
  try {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("width", "640");
    clone.setAttribute("height", "720");
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("snapshot"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 720;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#f4f5f7";
    ctx.fillRect(0, 0, 640, 720);
    ctx.drawImage(img, 0, 0, 640, 720);
    return canvas.toDataURL("image/png");
  } catch {
    return undefined; // previews are optional; the save still succeeds
  }
}

export interface StudioProps { initial?: { config: DesignConfig; slug: string; version: number } | null; initialStyle?: StyleId }

export function Studio({ initial = null, initialStyle = "hoodie" }: StudioProps) {
  const [config, setConfig] = useState<DesignConfig>(() => initial?.config ?? defaultDesignConfig(initialStyle));
  const [saved, setSaved] = useState<{ slug: string; version: number } | null>(initial ? { slug: initial.slug, version: initial.version } : null);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<Tab>("Style");
  const [view, setView] = useState<ViewId>("front");
  const [panel, setPanel] = useState<PanelId>("body");
  const [decoId, setDecoId] = useState<string | null>(null);
  const [zone, setZone] = useState<ZoneId | null>(null);
  const [artwork, setArtwork] = useState<ArtworkSources>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hexDraft, setHexDraft] = useState("");
  const [previewRow, setPreviewRow] = useState<number | null>(null);
  const [rosterNote, setRosterNote] = useState<string | null>(null);
  const frontRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLDivElement>(null);

  const style = CATALOGUE[config.styleId];
  const update = useCallback((patch: Partial<DesignConfig> | ((c: DesignConfig) => DesignConfig)) => {
    setConfig((c) => (typeof patch === "function" ? patch(c) : { ...c, ...patch }));
    setDirty(true);
    setError(null);
  }, []);

  // Load original artwork for a shared design so logos show in the preview.
  useEffect(() => {
    let live = true;
    for (const d of initial?.config.decorations ?? []) {
      if (!d.artworkId) continue;
      const id = d.artworkId;
      fetch(`/api/merch/artwork/${id}`).then((r) => (r.ok ? r.blob() : Promise.reject(new Error("missing")))).then(blobToDataUrl)
        .then((src) => live && setArtwork((a) => ({ ...a, [id]: src }))).catch(() => undefined);
    }
    return () => { live = false; };
  }, [initial]);

  const panels = designPanels(style, config.layoutId);
  const layouts = layoutsFor(style);
  const activePanel = panels.find((p) => p.id === panel) ?? panels[0];
  const activeHex = panelColour(config, activePanel.id);
  useEffect(() => setHexDraft(activeHex), [activeHex]);
  const setColour = (hex: string) => update((c) => ({ ...c, colours: { ...c.colours, [activePanel.id]: hex } }));

  const activeZone = style.zones.find((z) => z.id === zone) ?? style.zones[0];
  const zoneDecos = config.decorations.filter((d) => d.zoneId === activeZone.id);
  const deco = zoneDecos.find((d) => d.id === decoId) ?? zoneDecos[zoneDecos.length - 1];
  const full = config.decorations.length >= DECORATIONS_MAX;
  const addDeco = (d: Decoration) => {
    update((c) => (c.decorations.length >= DECORATIONS_MAX ? c : { ...c, decorations: [...c.decorations, withOffset(d, d.offsetXMm, d.offsetYMm)] }));
    setDecoId(d.id);
  };
  const removeDeco = (id: string) => update((c) => ({ ...c, decorations: c.decorations.filter((d) => d.id !== id) }));
  // Resizing can push artwork past the zone edge, so every change re-clamps the offset.
  const withOffset = (d: Decoration, x: number, y: number): Decoration => {
    const z = style.zones.find((q) => q.id === d.zoneId) ?? activeZone;
    const o = clampOffset(z, d, x, y);
    return { ...d, offsetXMm: o.x, offsetYMm: o.y };
  };
  const moveDeco = (x: number, y: number, id = deco?.id) => update((c) => ({ ...c, decorations: c.decorations.map((d) => (d.id === id ? withOffset(d, x, y) : d)) }));
  const setRoster = (roster: RosterRow[]) => update((c) => ({ ...c, roster: roster.slice(0, ROSTER_MAX) }));
  const patchRow = (i: number, patch: Partial<RosterRow>) => setRoster(config.roster.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const importRoster = async (file: File) => {
    const { rows, skipped, error: problem } = parseRoster(await file.text(), isOneSize(style), ROSTER_MAX - config.roster.length);
    if (problem) return setRosterNote(`Nothing was imported. ${problem}`);
    if (rows.length) setRoster([...config.roster, ...rows]);
    setRosterNote(`${rows.length} ${rows.length === 1 ? "person" : "people"} added${skipped ? `, ${skipped} ${skipped === 1 ? "row" : "rows"} skipped (no recognised size, or over the ${ROSTER_MAX}-line limit)` : ""}.`);
  };
  const addPersonalised = (zoneId: ZoneId, personalise: "name" | "number") => {
    const z = style.zones.find((q) => q.id === zoneId);
    if (!z) return;
    const d: Decoration = {
      id: `${zoneId}-${Date.now().toString(36)}`, zoneId, kind: "text", method: "screen-print", font: "block", colour: contrastInk(panelColour(config, zoneId.includes("sleeve") ? "sleeves" : "body")),
      text: personalise === "name" ? "SURNAME" : "26", personalise, offsetXMm: 0, offsetYMm: 0, rotationDeg: 0,
      widthMm: Math.round(z.maxWidthMm * 0.85), heightMm: Math.min(z.maxHeightMm, personalise === "name" ? 60 : 70),
    };
    update((c) => ({ ...c, decorations: [...c.decorations.filter((x) => x.zoneId !== zoneId || x.personalise !== personalise), d].slice(-DECORATIONS_MAX) }));
  };
  const patchDeco = (patch: Partial<Decoration>) => deco && update((c) => ({
    ...c,
    decorations: c.decorations.map((d) => (d.id === deco.id ? withOffset({ ...d, ...patch }, d.offsetXMm, d.offsetYMm) : d)),
  }));
  const newDeco = (kind: "text" | "logo", extra: Partial<Decoration> = {}): Decoration => ({
    id: `${activeZone.id}-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, zoneId: activeZone.id, kind, method: activeZone.id === "full-back" ? "screen-print" : "flat-embroidery",
    font: "block", colour: contrastInk(panelColour(config, "body")), offsetXMm: 0, offsetYMm: zoneDecos.length * 12, rotationDeg: 0, personalise: "none",
    widthMm: Math.round(activeZone.maxWidthMm * 0.8), heightMm: Math.round(Math.min(activeZone.maxHeightMm, kind === "text" ? activeZone.maxWidthMm * 0.25 : activeZone.maxHeightMm * 0.8)),
    ...extra,
  });
  const pickZone = (z: ZoneId) => {
    setZone(z);
    const v = style.zones.find((x) => x.id === z)?.view;
    if (v) setView(v);
  };

  const upload = async (file: File) => {
    setBusy("upload");
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/merch/artwork", { method: "POST", body: form });
      const data = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !data.id) throw new Error(data.error ?? "Upload failed");
      const src = await blobToDataUrl(file);
      setArtwork((a) => ({ ...a, [data.id!]: src }));
      addDeco(newDeco("logo", { artworkId: data.id }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    setBusy("save");
    setError(null);
    try {
      const keys = readKeys();
      const previews = { front: await snapshot(frontRef.current?.querySelector("svg") ?? null), back: await snapshot(backRef.current?.querySelector("svg") ?? null) };
      const res = await postJson<{ slug: string; version: number; editKey?: string }>("/api/merch/designs", {
        slug: saved?.slug, editKey: saved ? keys[saved.slug] : undefined, config, previews,
      });
      if (res.editKey) localStorage.setItem(KEYS, JSON.stringify({ ...keys, [res.slug]: res.editKey }));
      setSaved({ slug: res.slug, version: res.version });
      setDirty(false);
      window.history.replaceState(null, "", `/merch/studio?d=${res.slug}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(null);
    }
  };

  const tiers = useMemo(() => suggestCampaignTiers(config), [config]);
  const chart = useMemo(() => buildSizeChart(style, config.sizeChart.overrides, config.variantId), [style, config.sizeChart.overrides, config.variantId]);
  const unit = config.sizeChart.unit;
  const sizes = sizesFor(style);
  const setMeasure = (key: string, size: Size, raw: string) => {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return;
    const cm = unit === "in" ? inToCm(n) : Math.round(n * 10) / 10;
    update((c) => ({ ...c, sizeChart: { ...c.sizeChart, overrides: { ...c.sizeChart.overrides, [key]: { ...c.sizeChart.overrides[key], [size]: Math.min(200, Math.max(1, cm)) } } } }));
  };
  const pantone = nearestPantone(activeHex);
  const stock = stockColour(activeHex);
  const personalised = config.decorations.filter((d) => d.personalise !== "none");
  const shown = useMemo(() => personalisedConfig(config, previewRow === null ? null : config.roster[previewRow]), [config, previewRow]);
  const drag = useMemo(() => (tab === "Decoration" && deco ? { zone: activeZone, id: deco.id, onMove: moveDeco, onSelect: setDecoId } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tab, activeZone, deco?.id]);
  const free = deco ? { x: Math.floor((activeZone.maxWidthMm - deco.widthMm) / 2), y: activeZone.maxHeightMm - deco.heightMm } : { x: 0, y: 0 };
  const roams = Object.values(activeZone.roam).some(Boolean);
  const addButtons = (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className={btnGhost} disabled={full} onClick={() => addDeco(newDeco("text", { text: activeZone.id.includes("sleeve") ? "26" : "SOCIETY" }))}>Add text</button>
      <label className={cx(btnGhost, full ? "pointer-events-none opacity-50" : "cursor-pointer")}>
        {busy === "upload" ? "Uploading…" : "Upload logo"}
        <input type="file" className="sr-only" disabled={full} accept=".svg,.png,.jpg,.jpeg,.webp,image/svg+xml,image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
      </label>
      <p className="col-span-2 text-xs text-mute">{full ? `A design holds up to ${DECORATIONS_MAX} logos and texts. Remove one to add another.` : "SVG, PNG, JPG or WebP up to 8 MB. The original file is kept untouched and sent to the factory."}</p>
    </div>
  );
  const yTop = topAligned(activeZone.id) ? 0 : -Math.floor(free.y / 2);
  const shareUrl = saved ? `/merch/d/${saved.slug}` : null;

  return (
    <div className="mx-auto grid max-w-[1400px] gap-4 px-3 pb-28 pt-3 sm:px-5 lg:grid-cols-[minmax(0,1fr)_440px] lg:pb-6">
      <section className="lg:sticky lg:top-4 lg:self-start">
        <GarmentViewer config={shown} artwork={artwork} view={view} onView={setView} activeZone={tab === "Decoration" ? activeZone.id : null} drag={drag} className="h-[46vh] min-h-[320px] lg:h-[calc(100vh-190px)] lg:min-h-[480px]" />
      </section>

      <section className="min-w-0">
        <div className={card}>
          <label className={label} htmlFor="design-name">Design name</label>
          <input id="design-name" className={input} value={config.name} maxLength={80} onChange={(e) => update({ name: e.target.value })} />
          <p className="mt-2 text-xs text-mute">
            {style.name} · indicative price {formatGbp(tiers[0].unitPricePence)} at {tiers[0].minQty} pcs, {formatGbp(tiers[tiers.length - 1].unitPricePence)} at {tiers[tiers.length - 1].minQty}+
          </p>
        </div>

        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Designer sections">
          {TABS.map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={cx("min-h-11 shrink-0 rounded-[3px] px-3.5 text-sm font-semibold", tab === t ? "bg-accent text-white" : "border border-line bg-card text-ink hover:bg-wash")}>
              {t}
            </button>
          ))}
        </div>

        <div className={cx(card, "mt-3")}>
          {tab === "Style" && (
            <div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {STYLES.map((s) => (
                  <button key={s.id} type="button" aria-pressed={config.styleId === s.id}
                    onClick={() => { if (s.id !== config.styleId) { setConfig({ ...defaultDesignConfig(s.id), name: config.name }); setDirty(true); setZone(null); setPanel("body"); setView("front"); setPreviewRow(null); } }}
                    className={cx("rounded-[3px] border p-2 text-left", config.styleId === s.id ? "border-ink ring-1 ring-ink" : "border-line hover:bg-wash")}>
                    <FlatSvg config={config.styleId === s.id ? config : defaultDesignConfig(s.id)} view="front" className="h-20 w-full" />
                    <span className="mt-1 block text-sm font-semibold">{s.name}</span>
                  </button>
                ))}
              </div>
              <p className="mt-3 text-sm text-mute">{style.blurb}</p>
              {layouts.length > 0 && (
                <div className="mt-3">
                  <span className={label}>Panel layout</span>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" data-testid="layouts">
                    {layouts.map((l) => (
                      <button key={l.id} type="button" aria-pressed={config.layoutId === l.id} onClick={() => update({ layoutId: l.id })}
                        className={cx("rounded-[3px] border p-1.5 text-left", config.layoutId === l.id ? "border-ink ring-1 ring-ink" : "border-line hover:bg-wash")}>
                        <FlatSvg config={{ ...config, layoutId: l.id, decorations: [] }} view="front" className="h-14 w-full" title={`${l.label} layout`} />
                        <span className="mt-1 block text-[11px] font-semibold leading-tight">{l.label}</span>
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-mute">Pick a layout, then recolour each of its panels in Colours.</p>
                </div>
              )}
              {style.variants.length > 0 && (
                <div className="mt-3">
                  <span className={label}>Cut</span>
                  <div className="flex flex-wrap gap-2">
                    {style.variants.map((v) => (
                      <button key={v.id} type="button" aria-pressed={config.variantId === v.id} onClick={() => update({ variantId: v.id })}
                        className={cx("min-h-11 rounded-[3px] border px-4 text-sm font-semibold", config.variantId === v.id ? "border-accent bg-accent text-white" : "border-line hover:bg-wash")}>
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "Colours" && (
            <div>
              <span className={label}>Panel</span>
              <div className="flex flex-wrap gap-2">
                {panels.map((p) => (
                  <button key={p.id} type="button" aria-pressed={activePanel.id === p.id} onClick={() => setPanel(p.id)}
                    className={cx("flex min-h-11 items-center gap-2 rounded-[3px] border px-3 text-sm font-medium", activePanel.id === p.id ? "border-ink ring-1 ring-ink" : "border-line hover:bg-wash")}>
                    <span className="h-5 w-5 rounded-full border border-line" style={{ background: panelColour(config, p.id) }} />
                    {p.label}
                  </button>
                ))}
              </div>
              {PALETTES.map((pal) => (
                <div key={pal.id} className="mt-4">
                  <span className={label}>{pal.name}</span>
                  <div className="flex flex-wrap gap-2">
                    {pal.colours.map((c) => (
                      <button key={c.hex} type="button" title={`${stockColour(c.hex)?.code} ${c.name}`} aria-label={`${c.name} ${c.hex}`} aria-pressed={activeHex === c.hex} onClick={() => setColour(c.hex)}
                        className={cx("h-11 w-11 rounded-full border", activeHex === c.hex ? "border-ink ring-2 ring-ink ring-offset-2" : "border-line")} style={{ background: c.hex }} />
                    ))}
                  </div>
                </div>
              ))}
              <div className="mt-4 grid grid-cols-[auto_1fr] items-end gap-3">
                <div>
                  <label className={label} htmlFor="colour-picker">Custom</label>
                  <input id="colour-picker" type="color" value={activeHex} onChange={(e) => setColour(e.target.value.toUpperCase())} className="h-11 w-14 cursor-pointer rounded-[3px] border border-line bg-card p-1" />
                </div>
                <div>
                  <label className={label} htmlFor="colour-hex">Hex</label>
                  <input id="colour-hex" className={cx(input, "font-mono uppercase")} value={hexDraft} maxLength={7}
                    onChange={(e) => { setHexDraft(e.target.value); const h = normaliseHex(e.target.value); if (h && e.target.value.replace("#", "").length === 6) setColour(h); }}
                    onBlur={() => { const h = normaliseHex(hexDraft); if (h) setColour(h); else setHexDraft(activeHex); }} />
                </div>
              </div>
              <p className="mt-3 text-sm" data-testid="stock-colour">
                {stock ? <>Stock fabric colour <strong>{stock.code} {stock.name}</strong></> : <>Custom colour, not a stock fabric: <span className="text-mute">dyed to order, so allow extra lead time.</span></>}
              </p>
              <p className="mt-1 flex items-center gap-2 text-sm" data-testid="pantone">
                <span className="h-5 w-5 rounded border border-line" style={{ background: pantone.hex }} />
                Nearest Pantone: <strong>{pantone.name}</strong>
                <span className="text-mute">(approximate, confirm with a lab dip)</span>
              </p>
            </div>
          )}

          {tab === "Decoration" && (
            <div>
              <span className={label}>Placement</span>
              <div className="flex flex-wrap gap-2">
                {style.zones.map((z) => {
                  const used = config.decorations.some((d) => d.zoneId === z.id);
                  return (
                    <button key={z.id} type="button" aria-pressed={activeZone.id === z.id} onClick={() => pickZone(z.id)}
                      className={cx("min-h-11 rounded-[3px] border px-3 text-sm font-medium", activeZone.id === z.id ? "border-accent bg-accent text-white" : "border-line hover:bg-wash")}>
                      {z.label}{used ? " •" : ""}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-mute">Max {activeZone.maxWidthMm} x {activeZone.maxHeightMm} mm. {activeZone.placement}.</p>

              {!deco ? (
                <div className="mt-4">{addButtons}</div>
              ) : (
                <div className="mt-4 space-y-3">
                  <div>
                    <span className={label}>On the {activeZone.label.toLowerCase()} ({zoneDecos.length})</span>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Decorations in this placement" data-testid="deco-list">
                      {zoneDecos.map((d, i) => (
                        <button key={d.id} type="button" aria-pressed={d.id === deco.id} onClick={() => setDecoId(d.id)}
                          className={cx("min-h-[40px] max-w-[11rem] truncate rounded-[3px] border px-3 text-xs font-semibold", d.id === deco.id ? "border-ink ring-1 ring-ink" : "border-line hover:bg-wash")}>
                          {i + 1}. {d.kind === "text" ? d.text || "Text" : "Logo"}
                        </button>
                      ))}
                    </div>
                  </div>
                  {deco.kind === "text" ? (
                    <>
                      <div>
                        <label className={label} htmlFor="deco-text">Text (name, initials, year, squad number)</label>
                        <input id="deco-text" className={input} value={deco.text ?? ""} maxLength={40} onChange={(e) => patchDeco({ text: e.target.value })} />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className={label} htmlFor="deco-font">Font</label>
                          <select id="deco-font" className={input} value={deco.font} onChange={(e) => patchDeco({ font: e.target.value as Decoration["font"] })}>
                            {FONT_IDS.map((f) => <option key={f} value={f}>{FONT_LABEL[f]}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className={label} htmlFor="deco-colour">Thread / ink colour</label>
                          <input id="deco-colour" type="color" className="h-11 w-full cursor-pointer rounded-[3px] border border-line bg-card p-1" value={deco.colour} onChange={(e) => patchDeco({ colour: e.target.value.toUpperCase() })} />
                        </div>
                      </div>
                      <div>
                        <label className={label} htmlFor="deco-personalise">Personalisation</label>
                        <select id="deco-personalise" className={input} value={deco.personalise} onChange={(e) => patchDeco({ personalise: e.target.value as Decoration["personalise"] })}>
                          {(["none", "name", "number"] as const).map((k) => <option key={k} value={k}>{PERSONALISE_LABEL[k]}</option>)}
                        </select>
                        {deco.personalise !== "none" && <p className="mt-1 text-xs text-mute">The text above is a sample. Each garment gets the {deco.personalise} from the Team sheet tab.</p>}
                      </div>
                    </>
                  ) : (
                    <p className="rounded-[3px] bg-wash px-3 py-2 text-sm">Logo uploaded. The factory receives your original file, not this preview.</p>
                  )}
                  <div>
                    <label className={label} htmlFor="deco-method">Method</label>
                    <select id="deco-method" className={input} value={deco.method} onChange={(e) => patchDeco({ method: e.target.value as Decoration["method"] })}>
                      {METHOD_IDS.map((m) => <option key={m} value={m}>{METHODS[m].label}</option>)}
                    </select>
                    <p className="mt-1 text-xs text-mute">{METHODS[deco.method].note}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {(["widthMm", "heightMm"] as const).map((k) => {
                      const max = k === "widthMm" ? activeZone.maxWidthMm : activeZone.maxHeightMm;
                      return (
                        <div key={k}>
                          <label className={label} htmlFor={`deco-${k}`}>{k === "widthMm" ? "Width" : "Height"} (mm, max {max})</label>
                          <input id={`deco-${k}`} type="number" inputMode="numeric" min={10} max={max} className={input} value={deco[k]}
                            onChange={(e) => patchDeco({ [k]: Math.min(max, Math.max(10, Math.round(Number(e.target.value) || 10))) })} />
                        </div>
                      );
                    })}
                  </div>
                  <div>
                    <label className={label} htmlFor="deco-scale">Size</label>
                    <input id="deco-scale" type="range" min={10} max={100} value={Math.round(Math.max(deco.widthMm / activeZone.maxWidthMm, deco.heightMm / activeZone.maxHeightMm) * 100)} className="w-full"
                      onChange={(e) => {
                        const k = (Number(e.target.value) / 100) / Math.max(deco.widthMm / activeZone.maxWidthMm, deco.heightMm / activeZone.maxHeightMm);
                        patchDeco({ widthMm: Math.min(activeZone.maxWidthMm, Math.max(10, Math.round(deco.widthMm * k))), heightMm: Math.min(activeZone.maxHeightMm, Math.max(10, Math.round(deco.heightMm * k))) });
                      }} />
                  </div>
                  <div>
                    <label className={label} htmlFor="deco-rotation">Rotation ({deco.rotationDeg}°)</label>
                    <div className="flex items-center gap-2">
                      <input id="deco-rotation" type="range" min={-180} max={180} step={1} value={deco.rotationDeg} className="w-full" onChange={(e) => patchDeco({ rotationDeg: Number(e.target.value) })} />
                      {[-90, 0, 90].map((a) => (
                        <button key={a} type="button" aria-label={`Rotate to ${a} degrees`} className="min-h-[40px] min-w-[44px] rounded-[3px] border border-line text-xs font-semibold hover:bg-wash" onClick={() => patchDeco({ rotationDeg: a })}>{a}°</button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className={label}>Position</span>
                    <div className="flex flex-wrap gap-1.5" data-testid="deco-position">
                      {([["Left", -free.x, null], ["Centre", 0, null], ["Right", free.x, null], ["Top", null, yTop], ["Middle", null, yTop + Math.floor(free.y / 2)], ["Bottom", null, yTop + free.y]] as const).map(([l, x, y]) => (
                        <button key={l} type="button" className="min-h-[40px] rounded-[3px] border border-line px-3 text-xs font-semibold hover:bg-wash" onClick={() => moveDeco(x ?? deco.offsetXMm, y ?? deco.offsetYMm)}>{l}</button>
                      ))}
                      {([["←", -5, 0, "left"], ["→", 5, 0, "right"], ["↑", 0, -5, "up"], ["↓", 0, 5, "down"]] as const).map(([l, dx, dy, name]) => (
                        <button key={l} type="button" aria-label={`Nudge ${name} 5 mm`} className="min-h-[40px] min-w-[40px] rounded-[3px] border border-line text-sm font-semibold hover:bg-wash" onClick={() => moveDeco(deco.offsetXMm + dx, deco.offsetYMm + dy)}>{l}</button>
                      ))}
                    </div>
                    <p className="mt-1 text-xs text-mute" data-testid="deco-offset">
                      Drag the artwork on the model, or use the buttons.{roams ? ` It can leave the dashed print area and go anywhere on this ${activeZone.id.includes("sleeve") ? "sleeve" : activeZone.view === "back" ? "back panel" : "front panel"}, short of the seams. To put artwork on another panel, pick that placement above.` : ""} {deco.offsetXMm || deco.offsetYMm ? `Moved ${Math.abs(deco.offsetXMm)} mm ${deco.offsetXMm < 0 ? "left" : "right"}, ${Math.abs(deco.offsetYMm)} mm ${deco.offsetYMm < 0 ? "up" : "down"} from the standard position.` : "At the standard position."}
                    </p>
                  </div>
                  <button type="button" className="min-h-11 text-sm font-semibold text-stop" onClick={() => removeDeco(deco.id)}>Remove {deco.kind === "text" ? "this text" : "this logo"}</button>
                  <div className="border-t border-line pt-3">
                    <span className={label}>Add another to the {activeZone.label.toLowerCase()}</span>
                    {addButtons}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "Team sheet" && (
            <div>
              <p className="text-sm text-mute">One line per person: the name and number printed on their garment, and their size. Only add what goes on the garment, the factory sees this list.</p>
              {personalised.length === 0 ? (
                <div className="mt-3 rounded-[3px] bg-wash p-3 text-sm">
                  <p>Nothing on this design is personalised yet, so everyone gets the same garment.</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {style.zones.some((z) => z.id === "full-back") && !config.decorations.some((d) => d.zoneId === "full-back") && <button type="button" className={btnGhost} onClick={() => addPersonalised("full-back", "name")}>Add name on back</button>}
                    {style.zones.some((z) => z.id === "right-sleeve") && !config.decorations.some((d) => d.zoneId === "right-sleeve") && <button type="button" className={btnGhost} onClick={() => addPersonalised("right-sleeve", "number")}>Add number on sleeve</button>}
                  </div>
                  <p className="mt-2 text-xs text-mute">To personalise text already on the design, open it in Decoration and set Personalisation.</p>
                </div>
              ) : (
                <p className="mt-3 rounded-[3px] bg-wash px-3 py-2 text-sm" data-testid="personalised-summary">
                  Personalised: {personalised.map((d) => `${d.personalise} on ${style.zones.find((z) => z.id === d.zoneId)?.label.toLowerCase()}`).join(", ")}. Adds about {formatGbp(PERSONALISE_UNIT_PENCE)} factory cost per garment each.
                </p>
              )}
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[440px] text-sm" data-testid="roster">
                  <thead><tr className="text-left text-xs text-mute"><th className="pb-2 font-semibold">Name</th><th className="pb-2 font-semibold">No.</th><th className="pb-2 font-semibold">Size</th><th className="pb-2 font-semibold">Qty</th><th className="pb-2" /></tr></thead>
                  <tbody>
                    {config.roster.map((r, i) => (
                      <tr key={i} className={cx("border-t border-line", previewRow === i && "bg-wash")}>
                        <td className="py-1 pr-1"><input aria-label={`Name ${i + 1}`} className={cx(input, "min-h-[40px] px-2")} style={{ minWidth: 110 }} value={r.name} maxLength={24} onFocus={() => setPreviewRow(i)} onChange={(e) => patchRow(i, { name: e.target.value })} /></td>
                        <td className="py-1 pr-1"><input aria-label={`Number ${i + 1}`} className={cx(input, "min-h-[40px] px-2")} style={{ width: 64 }} value={r.number} maxLength={4} onFocus={() => setPreviewRow(i)} onChange={(e) => patchRow(i, { number: e.target.value })} /></td>
                        <td className="py-1 pr-1">
                          <select aria-label={`Size ${i + 1}`} className={cx(input, "min-h-[40px] px-2")} style={{ width: 84 }} value={r.size} disabled={isOneSize(style)} onChange={(e) => patchRow(i, { size: e.target.value as Size })}>
                            {(isOneSize(style) ? (["M"] as const) : SIZES).map((s) => <option key={s} value={s}>{sizeLabel(style, s)}</option>)}
                          </select>
                        </td>
                        <td className="py-1 pr-1"><input aria-label={`Quantity ${i + 1}`} type="number" inputMode="numeric" min={1} max={50} className={cx(input, "min-h-[40px] px-1 text-center")} style={{ width: 56 }} value={r.qty} onChange={(e) => patchRow(i, { qty: Math.min(50, Math.max(1, Math.floor(Number(e.target.value) || 1))) })} /></td>
                        <td className="py-1 text-right"><button type="button" aria-label={`Remove person ${i + 1}`} className="min-h-[40px] px-2 text-sm font-semibold text-stop" onClick={() => { setPreviewRow(null); setRoster(config.roster.filter((_, j) => j !== i)); }}>Remove</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={btnGhost} disabled={config.roster.length >= ROSTER_MAX} onClick={() => { setRoster([...config.roster, { name: "", number: "", size: "M", qty: 1 }]); setPreviewRow(config.roster.length); }}>Add person</button>
                <label className={cx(btnGhost, "cursor-pointer")}>
                  Upload spreadsheet (CSV)
                  <input type="file" className="sr-only" accept=".csv,.tsv,.txt,text/csv,text/plain" data-testid="roster-file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importRoster(f); e.target.value = ""; }} />
                </label>
                {previewRow !== null && <button type="button" className={btnGhost} onClick={() => setPreviewRow(null)}>Show sample text</button>}
              </div>
              <p className="mt-2 text-xs text-mute">Export from Excel or Google Sheets as CSV. The first row must be the headings name, number, size, qty. Click a row to preview that person&apos;s garment.</p>
              {rosterNote && <p className="mt-2 text-sm" role="status">{rosterNote}</p>}
              {rosterGaps(config) > 0 && <p className="mt-2 text-sm text-stop" role="alert">{rosterGaps(config)} {rosterGaps(config) === 1 ? "line is" : "lines are"} missing a name or number that this design prints. Fill them in, or the factory is told to check with you.</p>}
              {config.roster.length > 0 && (
                <p className="mt-2 text-sm" data-testid="roster-total">
                  <strong>{rosterUnits(config)} garments</strong>: {(isOneSize(style) ? (["M"] as const) : SIZES).map((s) => [s, config.roster.filter((r) => r.size === s).reduce((n, r) => n + r.qty, 0)] as const).filter(([, n]) => n > 0).map(([s, n]) => `${sizeLabel(style, s)} x ${n}`).join(", ")}
                </p>
              )}
            </div>
          )}

          {tab === "Fabric & trims" && (
            <div className="space-y-3">
              {style.gsmOptions.length > 0 && (
                <div>
                  <span className={label}>Fabric weight (GSM)</span>
                  <div className="flex flex-wrap gap-2">
                    {style.gsmOptions.map((g) => (
                      <button key={g} type="button" aria-pressed={config.fabric.gsm === g} onClick={() => update((c) => ({ ...c, fabric: { ...c.fabric, gsm: g } }))}
                        className={cx("min-h-11 rounded-[3px] border px-4 text-sm font-semibold", config.fabric.gsm === g ? "border-accent bg-accent text-white" : "border-line hover:bg-wash")}>
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <label className={label} htmlFor="composition">Composition</label>
                <select id="composition" className={input} value={config.fabric.composition} onChange={(e) => update((c) => ({ ...c, fabric: { ...c.fabric, composition: e.target.value } }))}>
                  {style.compositions.map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>
              <p className="text-xs text-mute">Zip, rib and drawcord colours are set per panel in the Colours tab.</p>
              {([["neckLabel", "Woven neck label"], ["careLabel", "Care label"], ["hangTag", "Hang tag"], ["notes", "Other trim notes"]] as const).map(([k, l]) => (
                <div key={k}>
                  <label className={label} htmlFor={`trim-${k}`}>{l}</label>
                  <input id={`trim-${k}`} className={input} value={config.trims[k]} maxLength={k === "notes" ? 600 : 200}
                    placeholder={k === "careLabel" ? "English fibre composition + wash care (required for UK sale)" : "Optional"}
                    onChange={(e) => update((c) => ({ ...c, trims: { ...c.trims, [k]: e.target.value } }))} />
                </div>
              ))}
            </div>
          )}

          {tab === "Sizes" && (
            <div>
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-semibold">Size chart (flat measurements)</span>
                <div className="flex rounded-[3px] border border-line p-0.5 text-xs font-semibold">
                  {(["cm", "in"] as const).map((u) => (
                    <button key={u} type="button" aria-pressed={unit === u} onClick={() => update((c) => ({ ...c, sizeChart: { ...c.sizeChart, unit: u } }))}
                      className={cx("min-h-[36px] rounded-[3px] px-3", unit === u ? "bg-accent text-white" : "")}>{u}</button>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-mute">
                      <th className="pb-2 pr-2 font-semibold">Measurement</th>
                      {sizes.map((s) => <th key={s} className="pb-2 text-center font-semibold">{sizeLabel(style, s)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {chart.map((row) => (
                      <tr key={row.key} className="border-t border-line">
                        <td className="py-1.5 pr-2 text-xs">{row.label}</td>
                        {sizes.map((s) => {
                          const cm = row.values[s] ?? 0;
                          return (
                            <td key={s} className="px-0.5 py-1.5">
                              <input aria-label={`${row.label} ${s}`} type="number" inputMode="decimal" step="0.5" key={`${unit}-${cm}`} defaultValue={unit === "in" ? cmToIn(cm) : cm}
                                onBlur={(e) => setMeasure(row.key, s, e.target.value)}
                                className="h-10 w-full min-w-[52px] rounded-[3px] border border-line px-1 text-center text-sm focus:border-accent" />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-mute">Edit any cell to override the standard grade. Values are stored in cm and shown on the tech pack with tolerances.</p>
            </div>
          )}
        </div>

        {error && <p role="alert" className="mt-3 rounded-[3px] border border-stop/30 bg-stop-soft px-3 py-2 text-sm text-stop">{error}</p>}

        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card/95 p-3 backdrop-blur lg:static lg:mt-3 lg:rounded-[4px] lg:border lg:p-4">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-2">
            <button type="button" className={cx(btnPrimary, "flex-1")} disabled={busy !== null || (!dirty && !!saved)} onClick={() => void save()}>
              {busy === "save" ? "Saving…" : saved ? (dirty ? `Save as v${saved.version + 1}` : `Saved v${saved.version}`) : "Save & get share link"}
            </button>
            {shareUrl && !dirty && (
              <>
                <Link href={shareUrl} className={btnGhost} data-testid="share-link">Share page</Link>
                <a href={`/api/merch/designs/${saved!.slug}/techpack?v=${saved!.version}`} target="_blank" rel="noreferrer" className={btnGhost} data-testid="techpack-link">Tech pack PDF</a>
              </>
            )}
          </div>
          {saved && <p className="mx-auto mt-2 max-w-[1400px] text-xs text-mute">Design code <span className="font-mono font-semibold text-ink" data-testid="design-code">{saved.slug}</span>. Every save is a new immutable version, so a factory quote always refers to one exact spec.</p>}
        </div>
      </section>

      {/* Off-screen flats used to rasterise the front/back preview snapshots on save. */}
      <div aria-hidden className="pointer-events-none fixed -left-[9999px] top-0 h-[720px] w-[640px]">
        <div ref={frontRef}><FlatSvg config={config} view="front" artwork={artwork} /></div>
        <div ref={backRef}><FlatSvg config={config} view="back" artwork={artwork} /></div>
      </div>
    </div>
  );
}
