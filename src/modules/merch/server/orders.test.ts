import { describe, expect, it } from "vitest";
import { defaultDesignConfig, type DesignConfig } from "../domain/schema";
import { createCampaign, placeOrder, toPublicCampaign } from "./campaigns";
import { db } from "./db";
import { saveDesign } from "./designs";
import { acceptQuote, createSupplierLink, submitQuote } from "./supplier";

const buyer = { buyerName: "Sam Buyer", buyerEmail: "sam@example.com", size: "M", qty: 5 };
const named = (cfg: DesignConfig): DesignConfig => ({
  ...cfg,
  decorations: [{ id: "b1", zoneId: "full-back", kind: "text", method: "print", text: "SURNAME", font: "block", colour: "#FFFFFF", widthMm: 200, heightMm: 60, offsetXMm: 0, offsetYMm: 0, rotationDeg: 0, personalise: "name" }],
});

async function campaign(config: DesignConfig, maxUnits = 20) {
  const { slug } = await saveDesign({ config });
  return createCampaign({ designSlug: slug, title: "Test batch", societyName: "Test Soc", moq: 20, maxUnits, closesAt: new Date(Date.now() + 86_400_000).toISOString(), sampleFirst: false, tiers: [{ minQty: 1, unitPricePence: 3000 }] });
}
const orders = async (campaignId: string) => db().find("merch_orders", { campaign_id: campaignId });

describe("order personalisation follows the design", () => {
  it("drops a name typed for a design that prints none", async () => {
    const c = await campaign(defaultDesignConfig("hoodie"));
    expect(toPublicCampaign(c, [], defaultDesignConfig("hoodie")).personalise).toEqual({ name: null, number: null });
    await placeOrder(c.slug, { ...buyer, backName: "SHAKYA", sleeveInitials: "7" });
    expect((await orders(c.id))[0]).toMatchObject({ back_name: "", sleeve_initials: "" });
  });

  it("requires the name when the design prints each person's name", async () => {
    const cfg = named(defaultDesignConfig("hoodie"));
    const c = await campaign(cfg);
    expect(toPublicCampaign(c, [], cfg).personalise.name).toBe("Full back");
    await expect(placeOrder(c.slug, buyer)).rejects.toThrow(/name to print/);
    await placeOrder(c.slug, { ...buyer, backName: "shakya" });
    expect((await orders(c.id))[0].back_name).toBe("SHAKYA");
    await placeOrder(c.slug, { ...buyer, backName: "García" });
    expect((await orders(c.id))[1].back_name).toBe("GARCÍA");
  });
});

describe("batch cap", () => {
  it("holds units for open checkouts and refuses the order that would pass the cap", async () => {
    const c = await campaign(defaultDesignConfig("hoodie"), 20);
    for (let i = 0; i < 4; i++) await placeOrder(c.slug, buyer);
    await expect(placeOrder(c.slug, { ...buyer, qty: 1 })).rejects.toThrow(/held in other buyers/);
    expect((await orders(c.id)).filter((o) => o.status === "pending")).toHaveLength(4);
  });
});

describe("ledger when the accepted quote changes", () => {
  it("posts a quote once and reverses it when another is accepted", async () => {
    const c = await campaign(defaultDesignConfig("hoodie"));
    const { link } = await createSupplierLink(c.id, "Factory");
    const quote = { currency: "GBP", unitMinor: 1000, sampleFeeMinor: 5000, freightMinor: 2000, incoterm: "DDP", leadSampleDays: 7, leadBulkDays: 30, note: "" };
    const fresh = async () => (await db().find("merch_campaigns", { id: c.id }))[0];
    await submitQuote(c, link.id, quote);
    await submitQuote(await fresh(), link.id, { ...quote, sampleFeeMinor: 3000 });
    const [first, second] = (await db().find("merch_supplier_updates", { campaign_id: c.id })).filter((u) => u.kind === "quote");
    const standing = async () => (await db().find("merch_ledger_entries", { campaign_id: c.id })).filter((e) => e.kind === "supplier_quoted_cost").reduce((n, e) => n + e.amount_pence, 0);

    await acceptQuote(await fresh(), first.id);
    await acceptQuote(await fresh(), first.id);
    expect(await standing()).toBe(-7000);
    await acceptQuote(await fresh(), second.id);
    expect(await standing()).toBe(-5000);
  });
});
