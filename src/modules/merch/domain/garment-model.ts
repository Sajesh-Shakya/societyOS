/**
 * Asset-driven garments: which .glb a style uses, which design panel colours each named mesh,
 * and the one state object (`garmentState`) that both the 3D model and the 2D flat are drawn from.
 * Pure data, no three.js, so it is unit-testable and safe to import on the server.
 */
import { CATALOGUE, getLayout, type LayoutBand, type PanelId, type StyleId, type ZoneId } from "./catalogue";
import { panelColour, type Decoration, type DesignConfig } from "./schema";

export const MODEL_IDS = ["hoodie", "tshirt", "quarterzip"] as const;
export type ModelId = (typeof MODEL_IDS)[number];
export const MODEL_URL: Record<ModelId, string> = { hoodie: "/models/hoodie.glb", tshirt: "/models/tshirt.glb", quarterzip: "/models/quarterzip.glb" };

export const MESH_NAMES = ["body", "sleeve_left", "sleeve_right", "hood", "collar", "collar_stand", "cuffs", "hem", "pocket", "drawstrings", "zipper", "zipper_pull"] as const;
export type MeshName = (typeof MESH_NAMES)[number];

/** Styles without an entry (jackets, beanie) keep the code-drawn model until a .glb exists for them. */
const STYLE_MODEL: Partial<Record<StyleId, { model: ModelId; hide: MeshName[] }>> = {
  hoodie: { model: "hoodie", hide: [] },
  "t-shirt": { model: "tshirt", hide: [] },
  "quarter-zip": { model: "quarterzip", hide: [] },
  "retro-quarter-zip": { model: "quarterzip", hide: [] },
  crewneck: { model: "quarterzip", hide: ["collar_stand", "zipper", "zipper_pull"] },
};
export function modelFor(styleId: StyleId): { model: ModelId; url: string; hide: MeshName[] } | null {
  const m = STYLE_MODEL[styleId];
  return m ? { ...m, url: MODEL_URL[m.model] } : null;
}

/** The design panel that colours each mesh. `zipper_pull` is metal and is not recoloured. */
export const MESH_PANEL: Record<Exclude<MeshName, "zipper_pull">, PanelId> = {
  body: "body", sleeve_left: "sleeves", sleeve_right: "sleeves", hood: "hood", collar: "collar", collar_stand: "collar",
  cuffs: "rib", hem: "rib", pocket: "pocket", drawstrings: "drawcord", zipper: "zip",
};

/** Yoke seam, mm below the high point shoulder (matches the 2D flat). */
export const YOKE_MM = 205;
export const PIPING_MM = 7;

/** Print zones as the 3D decals name them. */
export const DECAL_ZONE: Partial<Record<ZoneId, "front_chest" | "back_full" | "left_sleeve" | "right_sleeve" | "collar">> = {
  "left-chest": "front_chest", "right-chest": "front_chest", "centre-chest": "front_chest", "full-back": "back_full", "left-sleeve": "left_sleeve", "right-sleeve": "right_sleeve", "hood-collar": "collar",
};

export interface StripesConfig {
  /** Level bands, mm below the high point shoulder, with their resolved colour. */
  bands: (LayoutBand & { colour: string })[];
  yoke: { colour: string; piping: string } | null;
  sides: string | null;
}
export interface GarmentState {
  garmentType: StyleId;
  zoneColors: Record<Exclude<MeshName, "zipper_pull">, string>;
  stripesConfig: StripesConfig;
  decals: Decoration[];
}

export function garmentState(cfg: DesignConfig): GarmentState {
  const layout = getLayout(CATALOGUE[cfg.styleId], cfg.layoutId);
  const zoneColors = Object.fromEntries(Object.entries(MESH_PANEL).map(([mesh, panel]) => [mesh, panelColour(cfg, panel)])) as GarmentState["zoneColors"];
  return {
    garmentType: cfg.styleId,
    zoneColors,
    stripesConfig: {
      bands: (layout?.bands ?? []).map((b) => ({ ...b, colour: panelColour(cfg, b.panel) })),
      yoke: layout?.yoke ? { colour: panelColour(cfg, "yoke"), piping: panelColour(cfg, "piping") } : null,
      sides: layout?.sides ? panelColour(cfg, "side") : null,
    },
    decals: cfg.decorations,
  };
}
