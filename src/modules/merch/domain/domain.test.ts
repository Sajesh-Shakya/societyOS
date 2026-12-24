import { describe, expect, it } from "vitest";
import { CATALOGUE, STYLES } from "./catalogue";
import { nearestPantone, normaliseHex } from "./colour";
import { escapeCsvCell, toCsv } from "./csv";
import { decorationUnitCostPence } from "./decoration";
import { buildFlat } from "./flats";
import { computeMargin, DEFAULT_TAX, estimateStripeFeePence, importReserve, LEDGER_DISCLAIMER, splitSettlement, unionCostFlags } from "./ledger";
import { checkoutUnitPricePence, clampMoq, formatGbp, moqProgress, priceBreakRebatePence, suggestCampaignTiers, tierFor } from "./pricing";
import { defaultDesignConfig, DesignConfigError, parseDesignConfig } from "./schema";
import { buildSizeChart, cmToIn } from "./sizing";
import { nextStatus, transitionBlocker, type PipelineContext } from "./status";
import { checkLink, expiryFromNow, generateToken, hashToken } from "./tokens";

const tiers = [{ minQty: 20, unitPricePence: 3200 }, { minQty: 30, unitPricePence: 3000 }, { minQty: 50, unitPricePence: 2800 }];

describe("catalogue", () => {
  it("ships the 7 core styles with zones, tiers and a glb slot", () => {
    expect(STYLES.map((s) => s.id)).toEqual(["jacket", "hoodie", "quarter-zip", "retro-quarter-zip", "t-shirt", "crewneck", "beanie"]);
    for (const s of STYLES) {
      expect(s.zones.length).toBeGreaterThan(0);
      expect(s.priceTiers[0].minQty).toBeGreaterThanOrEqual(20);
      expect(s.moq.max).toBeLessThanOrEqual(50);
      expect(s.glb.url).toBeNull();
      for (const view of ["front", "back", "left", "right"] as const) expect(buildFlat(s, null, view).parts.length).toBeGreaterThan(0);
    }
    expect(CATALOGUE.jacket.variants.map((v) => v.id)).toEqual(["varsity", "coach", "windbreaker"]);
    expect(CATALOGUE["t-shirt"].variants.map((v) => v.id)).toEqual(["regular", "boxy"]);
  });
});

describe("pricing tiers and MOQ", () => {
  it("picks the highest tier reached", () => {
    expect(tierFor(tiers, 1).unitPricePence).toBe(3200);
    expect(tierFor(tiers, 29).unitPricePence).toBe(3200);
    expect(tierFor(tiers, 30).unitPricePence).toBe(3000);
    expect(tierFor(tiers, 80).unitPricePence).toBe(2800);
  });
  it("prices a checkout on units already paid plus this order", () => {
    expect(checkoutUnitPricePence(tiers, 28, 1)).toBe(3200);
    expect(checkoutUnitPricePence(tiers, 28, 2)).toBe(3000);
  });
  it("tracks MOQ thresholds", () => {
    expect(moqProgress(19, 20)).toMatchObject({ reached: false, remaining: 1, pct: 95 });
    expect(moqProgress(20, 20)).toMatchObject({ reached: true, remaining: 0, pct: 100 });
    expect(moqProgress(45, 20).pct).toBe(100);
    expect(clampMoq(5)).toBe(20);
    expect(clampMoq(90)).toBe(50);
  });
  it("owes early buyers the price-break difference", () => {
    const orders = [...Array(29).fill({ qty: 1, unitPricePence: 3200 }), { qty: 1, unitPricePence: 3000 }];
    expect(priceBreakRebatePence(orders, tiers)).toBe(29 * 200);
    expect(priceBreakRebatePence(orders.slice(0, 10), tiers)).toBe(0);
  });
  it("suggests cheaper prices at higher quantities and adds decoration cost", () => {
    const cfg = defaultDesignConfig("hoodie");
    const plain = suggestCampaignTiers(cfg);
    expect(plain[0].unitPricePence).toBeGreaterThan(plain[2].unitPricePence);
    expect(plain.every((t) => t.unitPricePence % 50 === 0)).toBe(true);
    const decorated = suggestCampaignTiers({ ...cfg, decorations: [{ id: "a", zoneId: "full-back", kind: "text", method: "embroidery", text: "ICHC", font: "block", colour: "#FFFFFF", widthMm: 300, heightMm: 300, offsetXMm: 0, offsetYMm: 0, rotationDeg: 0, personalise: "none" }] });
    expect(decorated[0].unitPricePence).toBeGreaterThan(plain[0].unitPricePence);
    expect(decorationUnitCostPence({ method: "embroidery", widthMm: 100, heightMm: 100 }, 20)).toBe(90 + 110 + 75);
  });
  it("formats pence", () => {
    expect(formatGbp(123456)).toBe("£1,234.56");
    expect(formatGbp(-5)).toBe("-£0.05");
  });
});

describe("ledger: 0% DCTS duty, 20% import VAT, fees and platform cut", () => {
  it("reserves 0% duty and 20% VAT on goods + freight for FOB", () => {
    expect(importReserve(100_000, 20_000, "FOB")).toMatchObject({ customsDuty: 0, importVat: 24_000, total: 24_000 });
    expect(importReserve(100_000, 20_000, "DDP").total).toBe(0);
    expect(importReserve(100_000, 0, "FOB", { ...DEFAULT_TAX, dutyBps: 1200 })).toMatchObject({ customsDuty: 12_000, importVat: 22_400 });
  });
  it("estimates card fees per charge", () => {
    expect(estimateStripeFeePence(3200)).toBe(48 + 20);
    expect(estimateStripeFeePence(0)).toBe(0);
  });
  it("computes platform_cut_net from orders and the accepted quote", () => {
    const paidOrders = Array.from({ length: 25 }, () => ({ qty: 1, unitPricePence: 3200, totalPence: 3200 }));
    const m = computeMargin({ paidOrders, tiers, quote: { currency: "GBP", unitMinor: 1100, sampleFeeMinor: 4000, freightMinor: 6000, incoterm: "FOB" } });
    expect(m.gross_collected).toBe(80_000);
    expect(m.estimated_stripe_fees).toBe(25 * 68);
    expect(m.supplier_quoted_cost).toBe(27_500 + 4000 + 6000);
    expect(m.uk_import_vat_duty_reserve).toBe(Math.round((27_500 + 6000) * 0.2));
    expect(m.customs_duty).toBe(0);
    expect(m.platform_cut_net).toBe(80_000 - 1700 - 37_500 - 6700);
    expect(m.disclaimer).toBe(LEDGER_DISCLAIMER);
  });
  it("converts USD quotes and flags a missing quote", () => {
    const paidOrders = [{ qty: 2, unitPricePence: 3000, totalPence: 6000 }];
    const usd = computeMargin({ paidOrders, tiers, quote: { currency: "USD", unitMinor: 1000, sampleFeeMinor: 0, freightMinor: 0, incoterm: "DDP" }, tax: { ...DEFAULT_TAX, usdToGbp: 0.8 } });
    expect(usd.supplier_goods).toBe(1600);
    expect(usd.uk_import_vat_duty_reserve).toBe(0);
    expect(computeMargin({ paidOrders, tiers, quote: null }).quote_missing).toBe(true);
  });
  it("splits 50/50 to the exact minor unit", () => {
    expect(splitSettlement(100_001)).toEqual({ deposit: 50_001, balance: 50_000 });
    expect(splitSettlement(100_000)).toEqual({ deposit: 50_000, balance: 50_000 });
    for (const total of [1, 3, 37_501, 999_999]) {
      const s = splitSettlement(total);
      expect(s.deposit + s.balance).toBe(total);
      expect(s.deposit - s.balance).toBeLessThanOrEqual(1);
    }
  });
  it("flags typical union PO and budget thresholds", () => {
    expect(unionCostFlags(19_999)).toHaveLength(0);
    expect(unionCostFlags(20_000)).toHaveLength(1);
    expect(unionCostFlags(50_000)).toHaveLength(2);
  });
});

describe("design schema", () => {
  it("accepts the default config for every style", () => {
    for (const s of STYLES) expect(parseDesignConfig(defaultDesignConfig(s.id)).styleId).toBe(s.id);
  });
  it("migrates a v1 config", () => {
    const v1 = { styleId: "hoodie", name: "Old hoodie", panelColors: { body: "#13294b" }, gsm: 450, composition: "100% cotton brushed fleece" };
    const cfg = parseDesignConfig(v1);
    expect(cfg.schemaVersion).toBe(4);
    expect(cfg.colours.body).toBe("#13294B");
    expect(cfg.fabric.gsm).toBe(450);
  });
  it("rejects bad colours, unknown zones, oversize decorations and logos without artwork", () => {
    const base = defaultDesignConfig("beanie");
    const bad = (patch: object) => () => parseDesignConfig({ ...base, ...patch });
    expect(bad({ colours: { body: "red" } })).toThrow(DesignConfigError);
    expect(bad({ colours: { hood: "#000000" } })).toThrow(DesignConfigError);
    expect(bad({ fabric: { gsm: 999, composition: "x" } })).toThrow(DesignConfigError);
    const deco = { id: "a", zoneId: "beanie-cuff", kind: "text", method: "embroidery", text: "ICU", widthMm: 80, heightMm: 40 };
    expect(parseDesignConfig({ ...base, decorations: [deco] }).decorations).toHaveLength(1);
    expect(bad({ decorations: [{ ...deco, zoneId: "full-back" }] })).toThrow(DesignConfigError);
    expect(bad({ decorations: [{ ...deco, widthMm: 200 }] })).toThrow(DesignConfigError);
    expect(bad({ decorations: [{ ...deco, kind: "logo", text: undefined }] })).toThrow(DesignConfigError);
    const two = parseDesignConfig({ ...base, decorations: [deco, { ...deco, id: "b", rotationDeg: 10 }] }).decorations;
    expect(two.map((d) => d.rotationDeg)).toEqual([0, 10]);
    expect(bad({ decorations: [deco, deco] })).toThrow(DesignConfigError);
    expect(bad({ decorations: [{ ...deco, rotationDeg: 181 }] })).toThrow(DesignConfigError);
    expect(bad({ schemaVersion: 99 })).toThrow(DesignConfigError);
  });
});

describe("supplier tokens", () => {
  it("stores only a SHA-256 hash and validates expiry and revocation", () => {
    const token = generateToken();
    const hash = hashToken(token);
    expect(token).toHaveLength(43);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(token);
    const now = new Date("2026-06-01T00:00:00Z");
    const link = { token_hash: hash, expires_at: expiryFromNow(60, now), revoked_at: null };
    expect(checkLink(link, token, now)).toEqual({ ok: true });
    expect(checkLink(link, generateToken(), now)).toEqual({ ok: false, reason: "invalid" });
    expect(checkLink(link, token, new Date("2026-08-01T00:00:00Z"))).toEqual({ ok: false, reason: "expired" });
    expect(checkLink({ ...link, revoked_at: now.toISOString() }, token, now)).toEqual({ ok: false, reason: "revoked" });
    expect(checkLink(null, token, now)).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("CSV escaping", () => {
  it("neutralises formula cells and quotes separators", () => {
    expect(escapeCsvCell("=SUM(A1:A9)")).toBe("'=SUM(A1:A9)");
    expect(escapeCsvCell("+44 7700")).toBe("'+44 7700");
    expect(escapeCsvCell("-1+1")).toBe("'-1+1");
    expect(escapeCsvCell("@cmd")).toBe("'@cmd");
    expect(escapeCsvCell('=HYPERLINK("http://x","y")')).toBe(`"'=HYPERLINK(""http://x"",""y"")"`);
    expect(escapeCsvCell(-5)).toBe("-5");
    expect(escapeCsvCell("O'Neil, J")).toBe(`"O'Neil, J"`);
    expect(toCsv([["a", 1], ["=b", null]])).toBe("a,1\r\n'=b,\r\n");
  });
});

describe("pipeline", () => {
  const ctx: PipelineContext = {
    sampleFirst: true, hasQuote: true, quoteAccepted: true, hasSampleQcMedia: true, sampleQcApproved: true,
    hasPreDispatchQcMedia: true, preDispatchQcApproved: true, depositRecorded: true, balanceRecorded: true, hasTracking: true, hasOriginProof: true,
  };
  it("only moves one step forward and skips sample steps when not sample-first", () => {
    expect(nextStatus("quoted", true)).toBe("sample_in_progress");
    expect(nextStatus("quoted", false)).toBe("bulk_deposit_paid");
    expect(nextStatus("delivered", true)).toBeNull();
    expect(transitionBlocker("quote_requested", "shipped", "supplier", ctx)).toMatch(/Cannot move/);
  });
  it("gates deposit and shipping", () => {
    expect(transitionBlocker("sample_qc_uploaded", "bulk_deposit_paid", "supplier", ctx)).toMatch(/buyer/);
    expect(transitionBlocker("sample_qc_uploaded", "bulk_deposit_paid", "admin", { ...ctx, sampleQcApproved: false })).toMatch(/sample QC/);
    expect(transitionBlocker("sample_qc_uploaded", "bulk_deposit_paid", "admin", ctx)).toBeNull();
    expect(transitionBlocker("pre_dispatch_qc_uploaded", "shipped", "supplier", { ...ctx, balanceRecorded: false })).toMatch(/balance/);
    expect(transitionBlocker("pre_dispatch_qc_uploaded", "shipped", "supplier", { ...ctx, hasTracking: false })).toMatch(/tracking/);
    expect(transitionBlocker("pre_dispatch_qc_uploaded", "shipped", "supplier", { ...ctx, hasOriginProof: false })).toMatch(/proof of origin/);
    expect(transitionBlocker("pre_dispatch_qc_uploaded", "shipped", "supplier", ctx)).toBeNull();
  });
});

describe("colour and sizing", () => {
  it("finds the nearest Pantone approximation", () => {
    expect(nearestPantone("#13294B").name).toBe("2767 C");
    expect(nearestPantone("#c9112f").name).toBe("186 C");
    expect(normaliseHex("abc")).toBe("#AABBCC");
    expect(normaliseHex("nope")).toBeNull();
  });
  it("grades the size chart and applies overrides", () => {
    const chart = buildSizeChart(CATALOGUE.hoodie, { chest: { XL: 66 } });
    const chest = chart.find((r) => r.key === "chest")!;
    expect(chest.values).toMatchObject({ XS: 54, M: 59, XL: 66, XXL: 66.5 });
    expect(cmToIn(59)).toBe(23.2);
    expect(Object.keys(buildSizeChart(CATALOGUE.beanie)[0].values)).toEqual(["M"]);
    const tee = CATALOGUE["t-shirt"];
    const m = (id: string) => Object.fromEntries(buildSizeChart(tee, {}, id).map((r) => [r.key, r.values.M]));
    expect(m("regular")).toMatchObject({ chest: 54, length: 72, sleeve: 22 });
    expect(m("boxy")).toMatchObject({ chest: 60, length: 67, sleeve: 24 });
  });
});

describe("kit designer: layouts, placement and team sheet", () => {
  it("offers layouts on the first subset and draws their panels on the flat", async () => {
    const { CATALOGUE, designPanels, layoutsFor, resolveShape } = await import("./catalogue");
    expect(layoutsFor(CATALOGUE.hoodie).length).toBe(10);
    expect(layoutsFor(CATALOGUE.jacket)).toHaveLength(0);
    expect(buildFlat(CATALOGUE.hoodie, null, "front", "hoops").parts.filter((p) => p.panel === "stripe")).toHaveLength(9);
    expect(buildFlat(CATALOGUE.hoodie, null, "front", "solid").parts.some((p) => p.panel === "stripe")).toBe(false);
    expect(designPanels(CATALOGUE.hoodie, "side-band").map((p) => p.id)).toEqual(expect.arrayContaining(["stripe", "side"]));
    expect(designPanels(CATALOGUE["retro-quarter-zip"], "solid").some((p) => p.id === "yoke")).toBe(false);
    expect(resolveShape(CATALOGUE["retro-quarter-zip"], null, "solid")).toMatchObject({ colourBlock: false });
    expect(resolveShape(CATALOGUE["retro-quarter-zip"], null, null)).toMatchObject({ colourBlock: true });
  });
  it("upgrades v2 designs and rejects unknown layouts", () => {
    const v2 = { schemaVersion: 2, styleId: "retro-quarter-zip", variantId: null, name: "Old", colours: { yoke: "#046A38" }, fabric: { gsm: 320, composition: "x" }, trims: {}, decorations: [], sizeChart: {} };
    const cfg = parseDesignConfig(v2);
    expect(cfg).toMatchObject({ schemaVersion: 4, layoutId: "yoke", roster: [] });
    expect(() => parseDesignConfig({ ...cfg, layoutId: "nope" })).toThrow(DesignConfigError);
    expect(() => parseDesignConfig({ ...defaultDesignConfig("jacket"), layoutId: "hoops" })).toThrow(DesignConfigError);
    expect(parseDesignConfig({ ...defaultDesignConfig("hoodie"), layoutId: "hoops", colours: { stripe: "#c8102e", yoke: "#FFFFFF" } }).colours.stripe).toBe("#C8102E");
  });
  it("loads designs saved with the old seven methods as printed or embroidered", () => {
    const old = { ...defaultDesignConfig("hoodie"), schemaVersion: 3, decorations: [
      { id: "a", zoneId: "left-chest", kind: "text", method: "chenille-patch", text: "A", widthMm: 80, heightMm: 40 },
      { id: "b", zoneId: "full-back", kind: "text", method: "dtf", text: "B", widthMm: 200, heightMm: 60 },
    ] };
    expect(parseDesignConfig(old).decorations.map((d) => d.method)).toEqual(["embroidery", "print"]);
  });
  it("every preset is a valid design on every style", async () => {
    const { STYLES } = await import("./catalogue");
    const { presetsFor, presetDecorations } = await import("./presets");
    for (const style of STYLES) {
      for (const preset of presetsFor(style)) {
        const decorations = presetDecorations(style, preset, "3f2b8c1e-0d4a-4b6f-9a57-2c1d0e9f8a7b", () => "#FFFFFF");
        expect(decorations.length, `${style.id} ${preset.id}`).toBeGreaterThan(0);
        expect(() => parseDesignConfig({ ...defaultDesignConfig(style.id), decorations }), `${style.id} ${preset.id}`).not.toThrow();
      }
    }
  });
  it("takes artwork larger than the standard print area, up to the panel", async () => {
    const { CATALOGUE } = await import("./catalogue");
    const { zoneMaxSize } = await import("./schema");
    const chest = CATALOGUE.hoodie.zones.find((z) => z.id === "left-chest")!;
    const max = zoneMaxSize(chest);
    expect(max.widthMm).toBeGreaterThan(chest.maxWidthMm);
    const deco = { id: "a", zoneId: "left-chest", kind: "text", method: "print", text: "ICU", widthMm: max.widthMm, heightMm: max.heightMm, offsetXMm: (chest.roam.right - chest.roam.left) / 2, offsetYMm: (chest.roam.down - chest.roam.up) / 2 };
    expect(parseDesignConfig({ ...defaultDesignConfig("hoodie"), decorations: [deco] }).decorations).toHaveLength(1);
    expect(() => parseDesignConfig({ ...defaultDesignConfig("hoodie"), decorations: [{ ...deco, widthMm: max.widthMm + 1 }] })).toThrow(DesignConfigError);
    expect(CATALOGUE.hoodie.zones.some((z) => z.id === "right-chest")).toBe(true);
  });
  it("keeps turned artwork on its panel and the jacket chest clear of the zip", async () => {
    const { CATALOGUE } = await import("./catalogue");
    const { clampOffset, fitToZone, rotatedExtent, zoneMaxSize } = await import("./schema");
    const cuff = CATALOGUE.beanie.zones[0], max = zoneMaxSize(cuff);
    const word = { id: "a", zoneId: "beanie-cuff", kind: "text", method: "embroidery", text: "ICU", widthMm: 100, heightMm: 28, rotationDeg: 90 };
    expect(() => parseDesignConfig({ ...defaultDesignConfig("beanie"), decorations: [word] })).toThrow(DesignConfigError);
    const fitted = fitToZone(cuff, word);
    expect(rotatedExtent(fitted).heightMm).toBeLessThanOrEqual(max.heightMm);
    expect(parseDesignConfig({ ...defaultDesignConfig("beanie"), decorations: [fitted] }).decorations).toHaveLength(1);
    const thin = fitToZone(cuff, { ...word, widthMm: 180, heightMm: 10, rotationDeg: 45 });
    expect(parseDesignConfig({ ...defaultDesignConfig("beanie"), decorations: [thin] }).decorations).toHaveLength(1);
    // A tall turned box has less room sideways... and more room is needed vertically: the clamp follows the turned box.
    const back = CATALOGUE.hoodie.zones.find((z) => z.id === "full-back")!;
    const flat = clampOffset(back, { widthMm: 300, heightMm: 60 }, 999, 0).x, turned = clampOffset(back, { widthMm: 300, heightMm: 60, rotationDeg: 90 }, 999, 0).x;
    expect(turned - flat).toBe(120);
    const jacketChest = CATALOGUE.jacket.zones.find((z) => z.id === "left-chest")!;
    // Wearer's left chest is centred 95 mm from centre front; moved as far towards the zip as allowed, a 100 mm logo stops 10 mm short.
    expect(95 + clampOffset(jacketChest, { widthMm: 100, heightMm: 100 }, -999, 0).x - 50).toBe(10);
  });
  it("keeps moved artwork inside its zone", async () => {
    const { CATALOGUE } = await import("./catalogue");
    const { clampOffset } = await import("./schema");
    const { decorationRect } = await import("./flats");
    const chest = CATALOGUE.hoodie.zones.find((z) => z.id === "centre-chest")!;
    const size = { widthMm: 200, heightMm: 100 };
    const mx = (chest.maxWidthMm - 200) / 2, free = chest.maxHeightMm - 100;
    expect(clampOffset(chest, size, 999, -999)).toEqual({ x: mx + chest.roam.right, y: -chest.roam.up });
    expect(clampOffset(chest, size, -999, 999)).toEqual({ x: -mx - chest.roam.left, y: free + chest.roam.down });
    const collar = CATALOGUE.hoodie.zones.find((z) => z.id === "hood-collar")!;
    expect(clampOffset(collar, { widthMm: collar.maxWidthMm, heightMm: collar.maxHeightMm }, 999, 999)).toEqual({ x: collar.roam.right, y: collar.roam.down });
    const { decorationCentre, offsetForCentre } = await import("./schema");
    const c = decorationCentre(chest, { ...size, offsetXMm: 30, offsetYMm: 20 });
    expect(offsetForCentre(chest, size, c.x, c.y)).toEqual({ x: 30, y: 20 });
    const fz = buildFlat(CATALOGUE.hoodie, null, "front").zones.find((z) => z.zone.id === "centre-chest")!;
    const base = decorationRect(fz, { widthMm: 200, heightMm: 100 });
    expect(decorationRect(fz, { widthMm: 200, heightMm: 100, offsetXMm: 30, offsetYMm: 20 })).toMatchObject({ x: base.x + 30, y: base.y + 20 });
    const deco = { id: "a", zoneId: "centre-chest", kind: "text", method: "print", text: "ICU", widthMm: 200, heightMm: 100 };
    expect(parseDesignConfig({ ...defaultDesignConfig("hoodie"), decorations: [{ ...deco, offsetXMm: mx + chest.roam.right, offsetYMm: 100 }] }).decorations[0].offsetXMm).toBe(mx + chest.roam.right);
    expect(() => parseDesignConfig({ ...defaultDesignConfig("hoodie"), decorations: [{ ...deco, offsetXMm: mx + chest.roam.right + 1 }] })).toThrow(DesignConfigError);
  });
  it("parses a team sheet and personalises the design per person", async () => {
    const { parseRoster } = await import("./roster");
    const { personalisedConfig, rosterUnits } = await import("./schema");
    const { rows, skipped } = parseRoster("Name,Number,Size,Qty\r\n\"O'Neil, Sam\",7,m,2\r\nPatel,10,Large,\r\nNoSize,3,,1\r\n");
    expect(rows).toEqual([{ name: "O'Neil, Sam", number: "7", size: "M", qty: 2 }, { name: "Patel", number: "10", size: "L", qty: 1 }]);
    expect(skipped).toBe(1);
    expect(parseRoster("Size;Name;No\nL;Okafor;4").rows).toEqual([{ name: "Okafor", number: "4", size: "L", qty: 1 }]);
    expect(parseRoster("name,number,size\nA,1,S\nB,2,XXS\nC,3,M", false, 1)).toEqual({ rows: [{ name: "A", number: "1", size: "S", qty: 1 }], skipped: 2 });
    expect(parseRoster("Name\tNo\tSize\nAli\t4\tXL").rows).toEqual([{ name: "Ali", number: "4", size: "XL", qty: 1 }]);
    expect(parseRoster("Name,Qty\nAlex Player,3", true).rows).toEqual([{ name: "Alex Player", number: "", size: "M", qty: 3 }]);
    // Anything but the known headings is refused, never guessed at.
    for (const sheet of ["Ali,#7,Small\nBea,8,M", "Player Number,Full Name,Size (UK)\n7,Ali,S", "Size,Name,Sponsor 1\nS,Ali,x", "Name,Size,Jersey Number,Quantity (pcs)\nAli,S,3,2", "Name,Number\nAli,3"]) {
      expect(parseRoster(sheet)).toMatchObject({ rows: [], error: expect.any(String) });
    }
    expect(parseRoster("Full Name,Quantity (pcs)\nAlex,3", true)).toMatchObject({ rows: [], error: expect.any(String) });
    const deco = { id: "a", zoneId: "full-back", kind: "text", method: "print", text: "SURNAME", widthMm: 250, heightMm: 60, personalise: "name" };
    const cfg = parseDesignConfig({ ...defaultDesignConfig("hoodie"), decorations: [deco], roster: rows });
    expect(rosterUnits(cfg)).toBe(3);
    const { rosterGaps } = await import("./schema");
    expect(rosterGaps(cfg)).toBe(0);
    expect(rosterGaps({ ...cfg, roster: [...cfg.roster, { name: "", number: "5", size: "S", qty: 1 }] })).toBe(1);
    expect(personalisedConfig(cfg, cfg.roster[1]).decorations[0].text).toBe("Patel");
    expect(personalisedConfig(cfg, null).decorations[0].text).toBe("SURNAME");
    expect(decorationUnitCostPence({ method: "print", widthMm: 100, heightMm: 100, personalise: "name" }, 20) - decorationUnitCostPence({ method: "print", widthMm: 100, heightMm: 100 }, 20)).toBe(120);
    expect(() => parseDesignConfig({ ...defaultDesignConfig("beanie"), roster: [{ name: "A", size: "XL" }] })).toThrow(DesignConfigError);
  });
  it("gives every stock colour a unique code", async () => {
    const { STOCK_COLOURS, stockColour } = await import("./colour");
    expect(new Set(STOCK_COLOURS.map((c) => c.hex)).size).toBe(STOCK_COLOURS.length);
    expect(stockColour("#13294b")).toMatchObject({ code: "MS-01", name: "Navy" });
    expect(stockColour("#123456")).toBeNull();
  });
});
