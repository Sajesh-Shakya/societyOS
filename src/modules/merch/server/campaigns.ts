/** Group-buy campaigns, orders, the paid-event handler and the margin ledger. */
import { z } from "zod";
import { adapters } from "../adapters";
import { mockSignature } from "../adapters/payments";
import { BRAND, merchConfig } from "../config";
import { CATALOGUE, SIZES, type Size } from "../domain/catalogue";
import { computeMargin, estimateStripeFeePence, type MarginSummary, type SupplierQuote } from "../domain/ledger";
import { checkoutUnitPricePence, clampMoq, formatGbp, moqProgress, nextTier, tierFor, type CampaignTier } from "../domain/pricing";
import type { DesignConfig } from "../domain/schema";
import { sizesFor } from "../domain/sizing";
import { randomSlug } from "../domain/tokens";
import { db, newId, nowIso, UniqueViolation } from "./db";
import { loadDesign, loadDesignVersionById } from "./designs";
import type { CampaignRow, LedgerKind, OrderRow, QuotePayload, SupplierUpdateRow } from "./types";

export class CampaignError extends Error {}

const tierSchema = z.object({ minQty: z.number().int().min(1).max(500), unitPricePence: z.number().int().min(100).max(50_000) });

export const createCampaignSchema = z.object({
  designSlug: z.string().regex(/^[a-z0-9]{6,24}$/, "Paste the design code from the share link"),
  title: z.string().trim().min(3).max(80),
  societyName: z.string().trim().min(2).max(80),
  moq: z.number().int(),
  maxUnits: z.number().int().min(1).max(500),
  closesAt: z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Pick a closing date"),
  sampleFirst: z.boolean(),
  tiers: z.array(tierSchema).min(1).max(4),
});

export async function createCampaign(raw: unknown): Promise<CampaignRow> {
  const input = createCampaignSchema.parse(raw);
  const loaded = await loadDesign(input.designSlug);
  if (!loaded) throw new CampaignError("No saved design with that code");
  const closes = new Date(input.closesAt);
  if (closes.getTime() <= Date.now()) throw new CampaignError("The closing date must be in the future");
  const moq = clampMoq(input.moq, merchConfig.moqLimits());
  const tiers = [...input.tiers].sort((a, b) => a.minQty - b.minQty);
  for (let i = 1; i < tiers.length; i++) {
    if (tiers[i].minQty === tiers[i - 1].minQty) throw new CampaignError("Each price break needs a different quantity");
    if (tiers[i].unitPricePence > tiers[i - 1].unitPricePence) throw new CampaignError("Price breaks must get cheaper as quantity grows");
  }
  const row: CampaignRow = {
    id: newId(), slug: randomSlug(6), design_id: loaded.design.id, design_version_id: loaded.version.id,
    title: input.title, society_name: input.societyName, moq, max_units: Math.max(moq, input.maxUnits),
    closes_at: closes.toISOString(), sample_first: input.sampleFirst, price_tiers: tiers, status: "live",
    pipeline_status: "quote_requested", po_reference: null, accepted_quote_id: null,
    sample_qc_approved_at: null, pre_dispatch_qc_approved_at: null, created_at: nowIso(),
  };
  await db().insert("merch_campaigns", row);
  return row;
}

export async function getCampaignBySlug(slug: string): Promise<CampaignRow | null> {
  if (!/^[a-z0-9]{4,24}$/.test(slug)) return null;
  return (await db().find("merch_campaigns", { slug }))[0] ?? null;
}
export async function getCampaignById(id: string): Promise<CampaignRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return (await db().find("merch_campaigns", { id }))[0] ?? null;
}

export async function paidOrders(campaignId: string): Promise<OrderRow[]> {
  return db().find("merch_orders", { campaign_id: campaignId, status: "paid" });
}

/** Everything the public campaign page may show. No buyer names, emails or personalisation. */
export interface PublicCampaign {
  slug: string; title: string; societyName: string; moq: number; maxUnits: number; closesAt: string; sampleFirst: boolean;
  open: boolean; closedReason: string | null; tiers: CampaignTier[]; units: number; pct: number; remaining: number; reached: boolean;
  currentPricePence: number; nextBreak: CampaignTier | null; sizeTally: Partial<Record<Size, number>>; sizes: Size[];
  /** Where this design prints each buyer's own name or number (the zone label), or null when it does not. */
  personalise: { name: string | null; number: string | null };
}

export function campaignOpenState(c: CampaignRow, units: number, now = Date.now()): { open: boolean; reason: string | null } {
  if (c.status !== "live") return { open: false, reason: c.status === "cancelled" ? "This group buy was cancelled" : "This group buy has closed" };
  if (new Date(c.closes_at).getTime() <= now) return { open: false, reason: "The order deadline has passed" };
  if (units >= c.max_units) return { open: false, reason: "This batch is full" };
  return { open: true, reason: null };
}

/** The print zones that take each buyer's own name or number, so the order form asks only for what the design prints. */
export function personalisedZones(config: DesignConfig): { name: string | null; number: string | null } {
  const zone = (kind: "name" | "number") => {
    const d = config.decorations.find((x) => x.personalise === kind);
    return d ? CATALOGUE[config.styleId].zones.find((z) => z.id === d.zoneId)?.label ?? "Garment" : null;
  };
  return { name: zone("name"), number: zone("number") };
}

export function toPublicCampaign(c: CampaignRow, orders: OrderRow[], config: DesignConfig): PublicCampaign {
  const styleId = config.styleId;
  const units = orders.reduce((n, o) => n + o.qty, 0);
  const progress = moqProgress(units, c.moq);
  const state = campaignOpenState(c, units);
  const sizeTally: Partial<Record<Size, number>> = {};
  for (const o of orders) sizeTally[o.size] = (sizeTally[o.size] ?? 0) + o.qty;
  return {
    slug: c.slug, title: c.title, societyName: c.society_name, moq: c.moq, maxUnits: c.max_units, closesAt: c.closes_at,
    sampleFirst: c.sample_first, open: state.open, closedReason: state.reason, tiers: c.price_tiers, units,
    pct: progress.pct, remaining: progress.remaining, reached: progress.reached,
    currentPricePence: tierFor(c.price_tiers, units + 1).unitPricePence, nextBreak: nextTier(c.price_tiers, units),
    sizeTally, sizes: sizesFor(CATALOGUE[styleId]), personalise: personalisedZones(config),
  };
}

export const orderSchema = z.object({
  buyerName: z.string().trim().min(2, "Enter your name").max(80),
  buyerEmail: z.string().trim().toLowerCase().email("Enter a valid email").max(120),
  size: z.enum(SIZES),
  qty: z.number().int().min(1).max(5),
  sleeveInitials: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{0,4}$/, "Up to 4 letters or digits").default(""),
  backName: z.string().trim().toUpperCase().regex(/^[\p{L}\p{M}\p{N} .'-]{0,14}$/u, "Up to 14 letters, digits or spaces").default(""),
});

/** How long an unpaid checkout holds its units. Stripe sessions expire at the same time (Stripe's minimum is 30 minutes). */
export const CHECKOUT_HOLD_MINUTES = 30;

/** Creates a pending order priced from DB state and returns the checkout URL. The browser never supplies a price. */
export async function placeOrder(slug: string, raw: unknown): Promise<{ url: string; orderId: string }> {
  const input = orderSchema.parse(raw);
  const campaign = await getCampaignBySlug(slug);
  if (!campaign) throw new CampaignError("Group buy not found");
  const loaded = await loadDesignVersionById(campaign.design_version_id);
  const style = loaded ? CATALOGUE[loaded.config.styleId] : null;
  if (!style) throw new CampaignError("Group buy design is unavailable");
  if (!sizesFor(style).includes(input.size)) throw new CampaignError("That size is not available for this style");
  // Personalisation is taken only for what this design prints per person, and is then required.
  const asks = personalisedZones(loaded!.config);
  const backName = asks.name ? input.backName : "";
  const number = asks.number ? input.sleeveInitials : "";
  if (asks.name && !backName) throw new CampaignError("Enter the name to print on your garment");
  if (asks.number && !number) throw new CampaignError("Enter the number to print on your garment");
  const paid = await paidOrders(campaign.id);
  const units = paid.reduce((n, o) => n + o.qty, 0);
  const state = campaignOpenState(campaign, units);
  if (!state.open) throw new CampaignError(state.reason ?? "This group buy is closed");
  // Checkouts still open hold their units, so buyers who are mid-payment cannot push the batch past its cap.
  const since = Date.now() - CHECKOUT_HOLD_MINUTES * 60_000;
  const held = (await db().find("merch_orders", { campaign_id: campaign.id, status: "pending" }))
    .filter((o) => new Date(o.created_at).getTime() > since).reduce((n, o) => n + o.qty, 0);
  const left = campaign.max_units - units - held;
  if (input.qty > left) throw new CampaignError(left > 0 ? `Only ${left} left in this batch` : "The last pieces are held in other buyers' checkouts. Try again in a few minutes");

  const unit = checkoutUnitPricePence(campaign.price_tiers, units, input.qty);
  const order: OrderRow = {
    id: newId(), campaign_id: campaign.id, ref: `MS-${randomSlug(4).toUpperCase()}`, buyer_name: input.buyerName, buyer_email: input.buyerEmail,
    size: input.size, qty: input.qty, sleeve_initials: number, back_name: backName,
    unit_price_pence: unit, total_pence: unit * input.qty, status: "pending", payment_provider: null, payment_ref: null, paid_at: null, created_at: nowIso(),
  };
  await db().insert("merch_orders", order);
  // Two buyers can pass the check above at the same moment. Re-count with this order in place and let the later one give way.
  const active = (await db().find("merch_orders", { campaign_id: campaign.id })).filter((o) => o.status === "paid" || (o.status === "pending" && new Date(o.created_at).getTime() > since));
  const at = (o: OrderRow) => new Date(o.created_at).getTime(); // the database may return a different timestamp format
  const ahead = active.filter((o) => o.status === "paid" || at(o) < at(order) || (at(o) === at(order) && o.id <= order.id)).reduce((n, o) => n + o.qty, 0);
  if (ahead > campaign.max_units) {
    await db().update("merch_orders", { id: order.id, status: "pending" }, { status: "cancelled" });
    throw new CampaignError("The last pieces were just taken by another buyer. Try a smaller quantity");
  }
  const payments = adapters().payments();
  const session = await payments.createCheckout({
    orderId: order.id, campaignSlug: campaign.slug, description: `${campaign.title} (${input.size})`,
    unitAmountPence: unit, quantity: input.qty, buyerEmail: input.buyerEmail, holdMinutes: CHECKOUT_HOLD_MINUTES,
  }).catch(async (e) => {
    // No checkout was created, so the order must not keep holding its units.
    await db().update("merch_orders", { id: order.id, status: "pending" }, { status: "cancelled" });
    throw e;
  });
  await db().update("merch_orders", { id: order.id }, { payment_provider: payments.mode, payment_ref: session.ref });
  return { url: session.url, orderId: order.id };
}

async function appendLedger(campaignId: string, orderId: string | null, kind: LedgerKind, amountPence: number, memo: string) {
  await db().insert("merch_ledger_entries", { id: newId(), campaign_id: campaignId, order_id: orderId, kind, amount_pence: amountPence, memo, created_at: nowIso() });
}
export { appendLedger };

export type PaidResult = "paid" | "duplicate" | "ignored";

/**
 * Single entry point for "money arrived" from Stripe webhooks and the mock sandbox. Idempotent:
 * the event id is claimed first (unique key), and the order flips pending -> paid by compare-and-set.
 */
export async function handlePaidEvent(provider: "stripe" | "mock", event: { eventId: string; orderId: string; amountPence: number; ref: string }): Promise<PaidResult> {
  const store = db();
  const order = (await store.find("merch_orders", { id: event.orderId }))[0];
  if (!order) return "ignored";
  if (event.amountPence !== order.total_pence) {
    console.error(`[merch:payments] amount mismatch for order ${order.ref}: expected ${order.total_pence}, got ${event.amountPence}`);
    return "ignored";
  }
  try {
    await store.insert("merch_payment_events", { event_id: `${provider}:${event.eventId}`, provider, order_id: order.id, created_at: nowIso() });
  } catch (e) {
    // A redelivered event still runs the steps below: each is idempotent, so a retry finishes a half-applied payment.
    if (!(e instanceof UniqueViolation)) throw e;
  }
  const updated = await store.update("merch_orders", { id: order.id, status: "pending" }, { status: "paid", paid_at: nowIso(), payment_provider: provider, payment_ref: event.ref });
  if (!updated.length && order.status !== "paid") return "duplicate"; // cancelled, or another delivery is mid-flight
  // The ledger is unique on (order, kind), so a concurrent or repeated delivery cannot post these twice.
  const post = async (kind: LedgerKind, amount: number) => {
    try {
      await appendLedger(order.campaign_id, order.id, kind, amount, `Order ${order.ref}`);
    } catch (e) {
      if (!(e instanceof UniqueViolation)) throw e;
    }
  };
  await post("gross_collected", order.total_pence);
  await post("estimated_stripe_fees", -estimateStripeFeePence(order.total_pence, merchConfig.tax()));
  if (!updated.length) return "duplicate";
  const campaign = await getCampaignById(order.campaign_id);
  await adapters().email.send({
    to: order.buyer_email,
    subject: `Order ${order.ref} confirmed: ${campaign?.title ?? "group buy"}`,
    text: `Thanks ${order.buyer_name}. We received ${formatGbp(order.total_pence)} for ${order.qty} x ${order.size}. ${BRAND.merchantOfRecord} is the seller of record. Production starts once the batch reaches its minimum.`,
  });
  return "paid";
}

export async function completeMockPayment(orderId: string, sig: string): Promise<{ result: PaidResult; campaignSlug: string | null }> {
  if (adapters().payments().mode !== "mock") throw new CampaignError("Sandbox payments are disabled");
  if (sig !== mockSignature(orderId)) throw new CampaignError("Invalid payment link");
  const order = (await db().find("merch_orders", { id: orderId }))[0];
  if (!order) throw new CampaignError("Order not found");
  const result = await handlePaidEvent("mock", { eventId: `mock_evt_${order.id}`, orderId: order.id, amountPence: order.total_pence, ref: `mock_cs_${order.id}` });
  const campaign = await getCampaignById(order.campaign_id);
  return { result, campaignSlug: campaign?.slug ?? null };
}

export function quoteFromUpdate(update: SupplierUpdateRow | undefined | null): SupplierQuote | null {
  if (!update || update.kind !== "quote") return null;
  const p = update.payload as QuotePayload;
  return { currency: p.currency, unitMinor: p.unitMinor, sampleFeeMinor: p.sampleFeeMinor, freightMinor: p.freightMinor, incoterm: p.incoterm };
}

export async function acceptedQuote(campaign: CampaignRow): Promise<{ update: SupplierUpdateRow; quote: SupplierQuote } | null> {
  if (!campaign.accepted_quote_id) return null;
  const update = (await db().find("merch_supplier_updates", { id: campaign.accepted_quote_id }))[0];
  const quote = quoteFromUpdate(update);
  return update && quote ? { update, quote } : null;
}

/** Margin recomputed from DB rows only: paid orders, the campaign's price tiers and the accepted quote. */
export async function campaignMargin(campaign: CampaignRow): Promise<MarginSummary> {
  const orders = await paidOrders(campaign.id);
  const accepted = await acceptedQuote(campaign);
  return computeMargin({
    paidOrders: orders.map((o) => ({ qty: o.qty, unitPricePence: o.unit_price_pence, totalPence: o.total_pence })),
    tiers: campaign.price_tiers,
    quote: accepted?.quote ?? null,
    tax: merchConfig.tax(),
  });
}
