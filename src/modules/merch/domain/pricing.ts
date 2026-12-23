/** Group-buy pricing. Pure functions over integer pence so the server can recompute everything from DB rows. */
import { CATALOGUE, type PriceTier } from "./catalogue";
import { decorationsUnitCostPence } from "./decoration";
import type { DesignConfig } from "./schema";

export interface CampaignTier { minQty: number; unitPricePence: number }

export const MOQ_LIMITS = { min: 20, max: 50 } as const;

/** Highest tier whose minQty is reached; below the first tier, the first tier applies. */
export function tierFor<T extends { minQty: number }>(tiers: T[], qty: number): T {
  if (!tiers.length) throw new Error("At least one price tier is required");
  const sorted = [...tiers].sort((a, b) => a.minQty - b.minQty);
  let hit = sorted[0];
  for (const t of sorted) if (qty >= t.minQty) hit = t;
  return hit;
}

export function nextTier<T extends { minQty: number }>(tiers: T[], qty: number): T | null {
  return [...tiers].sort((a, b) => a.minQty - b.minQty).find((t) => t.minQty > qty) ?? null;
}

export function moqProgress(paidUnits: number, moq: number) {
  const units = Math.max(0, Math.floor(paidUnits));
  return { units, moq, reached: units >= moq, remaining: Math.max(0, moq - units), pct: Math.min(100, Math.floor((units / moq) * 100)) };
}

export function clampMoq(moq: number, limits: { min: number; max: number } = MOQ_LIMITS): number {
  return Math.min(limits.max, Math.max(limits.min, Math.round(moq)));
}

/** Indicative ex-factory unit cost for a design at a quantity: blank tier + GSM uplift + decorations. */
export function estimateUnitCostPence(cfg: DesignConfig, qty: number): number {
  const style = CATALOGUE[cfg.styleId];
  const tier: PriceTier = tierFor(style.priceTiers, qty);
  const gsmUplift = Math.round(((cfg.fabric.gsm - style.defaultGsm) / 100) * 60);
  return tier.factoryUnitPence + gsmUplift + decorationsUnitCostPence(cfg.decorations, qty);
}

const roundUpTo = (pence: number, step: number) => Math.ceil(pence / step) * step;

/**
 * Suggested buyer price tiers: landed cost (factory + freight allowance + 20% import VAT reserve)
 * grossed up for a target platform margin, rounded up to the next 50p.
 */
export function suggestCampaignTiers(cfg: DesignConfig, opts: { freightPerUnitPence?: number; marginPct?: number } = {}): CampaignTier[] {
  const style = CATALOGUE[cfg.styleId];
  const freight = opts.freightPerUnitPence ?? 150;
  const margin = Math.min(0.8, Math.max(0, (opts.marginPct ?? 30) / 100));
  return style.priceTiers.map((t) => {
    const landed = (estimateUnitCostPence(cfg, t.minQty) + freight) * 1.2;
    return { minQty: t.minQty, unitPricePence: roundUpTo(landed / (1 - margin), 50) };
  });
}

/** Price a buyer pays now: the tier reached once their units are added to the units already paid for. */
export function checkoutUnitPricePence(tiers: CampaignTier[], paidUnits: number, qty: number): number {
  return tierFor(tiers, paidUnits + qty).unitPricePence;
}

/**
 * Early buyers pay a higher tier than the one the campaign finishes in. The difference is owed back
 * to them and is deducted from the platform margin until refunded.
 */
export function priceBreakRebatePence(orders: { qty: number; unitPricePence: number }[], tiers: CampaignTier[]): number {
  if (!orders.length) return 0;
  const units = orders.reduce((n, o) => n + o.qty, 0);
  const finalPrice = tierFor(tiers, units).unitPricePence;
  return orders.reduce((sum, o) => sum + Math.max(0, o.unitPricePence - finalPrice) * o.qty, 0);
}

export function formatGbp(pence: number): string {
  const sign = pence < 0 ? "-" : "";
  const abs = Math.abs(Math.round(pence));
  return `${sign}£${Math.floor(abs / 100).toLocaleString("en-GB")}.${String(abs % 100).padStart(2, "0")}`;
}
