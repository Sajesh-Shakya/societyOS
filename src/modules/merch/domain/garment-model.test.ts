import { describe, expect, it } from "vitest";
import { STYLE_IDS } from "./catalogue";
import { garmentState, modelFor } from "./garment-model";
import { defaultDesignConfig } from "./schema";

describe("garment model mapping", () => {
  it("gives the hoodie, T-shirt and quarter zips a .glb and leaves jackets and the beanie code-drawn", () => {
    expect(modelFor("hoodie")?.url).toBe("/models/hoodie.glb");
    expect(modelFor("t-shirt")?.url).toBe("/models/tshirt.glb");
    expect(modelFor("quarter-zip")?.url).toBe("/models/quarterzip.glb");
    expect(modelFor("crewneck")?.hide).toContain("zipper");
    expect(modelFor("jacket")).toBeNull();
    expect(modelFor("beanie")).toBeNull();
  });

  it("derives zone colours, stripes and decals from the one design config", () => {
    const cfg = { ...defaultDesignConfig("hoodie"), layoutId: "hoops" };
    cfg.colours = { ...cfg.colours, stripe: "#ff0000", hood: "#00ff00" };
    const s = garmentState(cfg);
    expect(s.garmentType).toBe("hoodie");
    expect(s.zoneColors.hood).toBe("#00ff00");
    expect(s.zoneColors.sleeve_left).toBe(s.zoneColors.sleeve_right);
    expect(s.stripesConfig.bands).toHaveLength(3);
    expect(s.stripesConfig.bands.every((b) => b.colour === "#ff0000")).toBe(true);
    expect(s.decals).toBe(cfg.decorations);
  });

  it("resolves a state for every style", () => {
    for (const id of STYLE_IDS) expect(garmentState(defaultDesignConfig(id)).zoneColors.body).toMatch(/^#/);
  });
});
