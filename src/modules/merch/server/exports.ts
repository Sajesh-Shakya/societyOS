/** CSV exports. Every cell goes through the formula-safe escaper. */
import { CATALOGUE } from "../domain/catalogue";
import { toCsv } from "../domain/csv";
import { PAYOUT_METHOD_LABEL, unionCostFlags } from "../domain/ledger";
import { sizeLabel, sizesFor } from "../domain/sizing";
import { campaignMargin, paidOrders } from "./campaigns";
import { db } from "./db";
import { loadDesignVersionById } from "./designs";
import type { CampaignRow } from "./types";

const gbp = (pence: number) => (pence / 100).toFixed(2);

/** Factory size split: quantities and personalisation only. No buyer names or emails. */
export async function sizeBreakdownCsv(campaign: CampaignRow): Promise<string> {
  const orders = await paidOrders(campaign.id);
  const loaded = await loadDesignVersionById(campaign.design_version_id);
  const style = loaded ? CATALOGUE[loaded.config.styleId] : null;
  const sizes = style ? sizesFor(style) : [];
  const rows: unknown[][] = [["Campaign", campaign.title], ["PO reference", campaign.po_reference ?? ""], [], ["Size", "Quantity"]];
  for (const s of sizes) rows.push([style ? sizeLabel(style, s) : s, orders.filter((o) => o.size === s).reduce((n, o) => n + o.qty, 0)]);
  rows.push(["TOTAL", orders.reduce((n, o) => n + o.qty, 0)], [], ["Order ref", "Size", "Quantity", "Number / initials", "Name"]);
  if (loaded?.config.roster.length) rows.splice(2, 0, ["Note", "These paid orders are the production quantities and personalisation. They replace the team sheet printed in the tech pack."]);
  for (const o of orders) rows.push([o.ref, style ? sizeLabel(style, o.size) : o.size, o.qty, o.sleeve_initials, o.back_name]);
  return toCsv(rows);
}

export async function sizeBreakdownText(campaign: CampaignRow): Promise<string> {
  const orders = await paidOrders(campaign.id);
  const tally = new Map<string, number>();
  for (const o of orders) tally.set(o.size, (tally.get(o.size) ?? 0) + o.qty);
  return [...tally.entries()].map(([s, n]) => `${s} x ${n}`).join(", ");
}

/** Admin-only: one row per order plus payout rows, for reconciling Stripe and bank statements. */
export async function reconciliationCsv(): Promise<string> {
  const store = db();
  const campaigns = await store.find("merch_campaigns");
  const rows: unknown[][] = [["Type", "Campaign", "PO reference", "Ref", "Date", "Status", "Units", "Gross GBP", "Provider", "Provider ref", "Currency", "Amount", "Method"]];
  for (const c of campaigns) {
    for (const o of await store.find("merch_orders", { campaign_id: c.id })) {
      rows.push(["order", c.title, c.po_reference ?? "", o.ref, (o.paid_at ?? o.created_at).slice(0, 10), o.status, o.qty, gbp(o.total_pence), o.payment_provider ?? "", o.payment_ref ?? "", "GBP", gbp(o.total_pence), ""]);
    }
    for (const p of await store.find("merch_payouts", { campaign_id: c.id })) {
      rows.push([`payout_${p.stage}`, c.title, c.po_reference ?? "", p.reference, p.paid_on, "recorded", "", "", "", "", p.currency, gbp(p.amount_minor), PAYOUT_METHOD_LABEL[p.method]]);
    }
    const m = await campaignMargin(c);
    rows.push(["margin", c.title, c.po_reference ?? "", "platform_cut_net", new Date().toISOString().slice(0, 10), m.quote_missing ? "no quote yet" : "estimate", m.units, gbp(m.gross_collected), "", "", "GBP", gbp(m.platform_cut_net), ""]);
  }
  return toCsv(rows);
}

/** Admin-only: who ordered what, for handing out garments and matching refunds. Never sent to the supplier. */
export async function buyersCsv(campaign: CampaignRow): Promise<string> {
  const rows: unknown[][] = [["Order ref", "Name", "Email", "Size", "Quantity", "Number / initials", "Name on garment", "Status", "Total GBP", "Paid on"]];
  for (const o of await db().find("merch_orders", { campaign_id: campaign.id })) {
    rows.push([o.ref, o.buyer_name, o.buyer_email, o.size, o.qty, o.sleeve_initials, o.back_name, o.status, gbp(o.total_pence), o.paid_at?.slice(0, 10) ?? ""]);
  }
  // The byte order mark makes Excel read accented and non-Latin buyer names as UTF-8.
  return `\uFEFF${toCsv(rows)}`;
}

/** Optional sheet for a society treasurer. Flags typical union PO / budget thresholds; it is not a compliance check. */
export async function unionCostSummaryCsv(campaign: CampaignRow): Promise<string> {
  const m = await campaignMargin(campaign);
  const flags = unionCostFlags(m.gross_collected);
  return toCsv([
    ["Society Union Cost Summary"],
    ["Society", campaign.society_name],
    ["Item", campaign.title],
    ["PO reference", campaign.po_reference ?? "not generated"],
    ["Units ordered", m.units],
    ["Total collected from members (GBP)", gbp(m.gross_collected)],
    ["Average price per unit (GBP)", m.units ? gbp(Math.round(m.gross_collected / m.units)) : "0.00"],
    ["Order deadline", campaign.closes_at.slice(0, 10)],
    [],
    ["Checks to raise with your union finance team"],
    ...(flags.length ? flags.map((f) => [f]) : [["Below the typical £200 PO and £500 budget thresholds"]]),
    [],
    ["Thresholds are typical values only. Your union's own finance rules apply."],
  ]);
}
