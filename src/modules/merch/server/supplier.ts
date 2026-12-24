/** Tokenized zero-login supplier portal and the admin actions that gate the pipeline. */
import { z } from "zod";
import { adapters } from "../adapters";
import { merchConfig } from "../config";
import { importReserve, PAYOUT_METHODS, splitSettlement, supplierTotalMinor, toPence } from "../domain/ledger";
import { nextStatus, transitionBlocker, type Actor, type PipelineContext, type PipelineStatus } from "../domain/status";
import { checkLink, expiryFromNow, generateToken, hashToken, randomSlug, TOKEN_RE } from "../domain/tokens";
import { acceptedQuote, appendLedger, campaignMargin, getCampaignById, paidOrders, quoteFromUpdate } from "./campaigns";
import { db, newId, nowIso } from "./db";
import type { CampaignRow, PayoutRow, QcMediaPayload, SupplierLinkRow, SupplierUpdateKind, SupplierUpdateRow } from "./types";

export class SupplierError extends Error {}

export async function createSupplierLink(campaignId: string, label: string): Promise<{ token: string; link: SupplierLinkRow }> {
  const token = generateToken();
  const link: SupplierLinkRow = {
    id: newId(), campaign_id: campaignId, token_hash: hashToken(token), label: label.trim().slice(0, 80) || "Supplier",
    expires_at: expiryFromNow(merchConfig.supplierLinkDays()), revoked_at: null, created_at: nowIso(),
  };
  await db().insert("merch_supplier_links", link);
  return { token, link };
}

export async function revokeSupplierLink(linkId: string): Promise<void> {
  await db().update("merch_supplier_links", { id: linkId, revoked_at: null }, { revoked_at: nowIso() });
}

export type ResolvedLink = { ok: true; link: SupplierLinkRow; campaign: CampaignRow } | { ok: false; reason: "invalid" | "expired" | "revoked" };

export async function resolveSupplierToken(token: string): Promise<ResolvedLink> {
  if (!TOKEN_RE.test(token)) return { ok: false, reason: "invalid" };
  const link = (await db().find("merch_supplier_links", { token_hash: hashToken(token) }))[0];
  const check = checkLink(link, token);
  if (!check.ok) return check;
  const campaign = await getCampaignById(link.campaign_id);
  return campaign ? { ok: true, link, campaign } : { ok: false, reason: "invalid" };
}

export interface PipelineSnapshot { updates: SupplierUpdateRow[]; payouts: PayoutRow[]; ctx: PipelineContext; next: PipelineStatus | null }

export async function pipelineSnapshot(campaign: CampaignRow): Promise<PipelineSnapshot> {
  const updates = await db().find("merch_supplier_updates", { campaign_id: campaign.id });
  const payouts = await db().find("merch_payouts", { campaign_id: campaign.id });
  const media = (stage: QcMediaPayload["stage"]) => updates.some((u) => u.kind === "qc_media" && (u.payload as QcMediaPayload).stage === stage);
  const ctx: PipelineContext = {
    sampleFirst: campaign.sample_first,
    hasQuote: updates.some((u) => u.kind === "quote"),
    quoteAccepted: !!campaign.accepted_quote_id,
    hasSampleQcMedia: media("sample"),
    sampleQcApproved: !!campaign.sample_qc_approved_at,
    hasPreDispatchQcMedia: media("pre_dispatch"),
    preDispatchQcApproved: !!campaign.pre_dispatch_qc_approved_at,
    depositRecorded: payouts.some((p) => p.stage === "deposit"),
    balanceRecorded: payouts.some((p) => p.stage === "balance"),
    hasTracking: updates.some((u) => u.kind === "tracking"),
    hasOriginProof: updates.some((u) => u.kind === "origin_proof"),
  };
  return { updates, payouts, ctx, next: nextStatus(campaign.pipeline_status, campaign.sample_first) };
}

async function addUpdate(campaign: CampaignRow, linkId: string | null, actor: Actor, kind: SupplierUpdateKind, payload: SupplierUpdateRow["payload"]): Promise<SupplierUpdateRow> {
  const row: SupplierUpdateRow = { id: newId(), campaign_id: campaign.id, link_id: linkId, actor, kind, payload, created_at: nowIso() };
  await db().insert("merch_supplier_updates", row);
  return row;
}

/** Moves the pipeline one step if the gates allow it. Compare-and-set on the current status. */
export async function advancePipeline(campaign: CampaignRow, to: PipelineStatus, actor: Actor, linkId: string | null = null): Promise<void> {
  const snap = await pipelineSnapshot(campaign);
  const blocker = transitionBlocker(campaign.pipeline_status, to, actor, snap.ctx);
  if (blocker) throw new SupplierError(blocker);
  const moved = await db().update("merch_campaigns", { id: campaign.id, pipeline_status: campaign.pipeline_status }, { pipeline_status: to });
  if (!moved.length) throw new SupplierError("The status changed in the meantime, reload and try again");
  await addUpdate(campaign, linkId, actor, "status", { from: campaign.pipeline_status, to });
}

const money = z.number().int().min(0).max(100_000_000);
export const quoteSchema = z.object({
  currency: z.enum(["GBP", "USD"]),
  unitMinor: money.min(1, "Enter a unit price"),
  sampleFeeMinor: money,
  freightMinor: money,
  incoterm: z.enum(["FOB", "DDP"]),
  leadSampleDays: z.number().int().min(0).max(120),
  leadBulkDays: z.number().int().min(1).max(365),
  note: z.string().trim().max(500).default(""),
});

export async function submitQuote(campaign: CampaignRow, linkId: string, raw: unknown): Promise<void> {
  const quote = quoteSchema.parse(raw);
  const snap = await pipelineSnapshot(campaign);
  if (snap.ctx.depositRecorded) throw new SupplierError("The deposit has been paid against the accepted quote, so it can no longer be changed");
  await addUpdate(campaign, linkId, "supplier", "quote", quote);
  if (campaign.pipeline_status === "quote_requested") await advancePipeline(campaign, "quoted", "supplier", linkId);
}

const httpsUrl = z.string().trim().max(500).refine((s) => {
  try {
    return new URL(s).protocol === "https:";
  } catch {
    return false;
  }
}, "Paste an https:// link (Google Drive, WeTransfer, WhatsApp media link)");

export const qcMediaSchema = z.object({ stage: z.enum(["sample", "pre_dispatch"]), url: httpsUrl, note: z.string().trim().max(300).default("") });
export const trackingSchema = z.object({
  carrier: z.string().trim().min(2).max(60),
  trackingNumber: z.string().trim().min(4).max(60),
  invoiceNumber: z.string().trim().min(1, "Enter the commercial invoice number").max(60),
});
export const originProofSchema = z.object({
  type: z.enum(["invoice_declaration", "gsp_form_a"]),
  reference: z.string().trim().min(2, "Enter the invoice number or Form A serial").max(80),
  issuedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the issue date"),
});

export async function addQcMedia(campaign: CampaignRow, linkId: string, raw: unknown): Promise<void> {
  await addUpdate(campaign, linkId, "supplier", "qc_media", qcMediaSchema.parse(raw));
}
export async function setTracking(campaign: CampaignRow, linkId: string, raw: unknown): Promise<void> {
  await addUpdate(campaign, linkId, "supplier", "tracking", trackingSchema.parse(raw));
}
export async function setOriginProof(campaign: CampaignRow, linkId: string, raw: unknown): Promise<void> {
  await addUpdate(campaign, linkId, "supplier", "origin_proof", originProofSchema.parse(raw));
}

// ---- Admin side ----

export async function acceptQuote(campaign: CampaignRow, updateId: string): Promise<void> {
  const update = (await db().find("merch_supplier_updates", { id: updateId, campaign_id: campaign.id }))[0];
  const quote = quoteFromUpdate(update);
  if (!quote) throw new SupplierError("Quote not found");
  const snap = await pipelineSnapshot(campaign);
  if (snap.ctx.depositRecorded) throw new SupplierError("A deposit was already paid against the accepted quote");
  if (campaign.accepted_quote_id === updateId) return; // already accepted: nothing to post again
  // The ledger is append-only, so whatever cost and reserve still stand (a replaced quote, or an attempt that
  // failed part-way) are reversed before the new quote is posted. The quote is marked accepted last, so a retry redoes this.
  const posted = (await db().find("merch_ledger_entries", { campaign_id: campaign.id })).filter((e) => e.order_id === null);
  for (const kind of ["supplier_quoted_cost", "uk_import_vat_duty_reserve"] as const) {
    const standing = posted.filter((e) => e.kind === kind).reduce((n, e) => n + e.amount_pence, 0);
    if (standing !== 0) await appendLedger(campaign.id, null, kind, -standing, "Reversal: a different quote was accepted");
  }
  const units = (await paidOrders(campaign.id)).reduce((n, o) => n + o.qty, 0);
  const tax = merchConfig.tax();
  const goods = toPence(quote.unitMinor * units, quote.currency, tax.usdToGbp);
  const freight = toPence(quote.freightMinor, quote.currency, tax.usdToGbp);
  const sample = toPence(quote.sampleFeeMinor, quote.currency, tax.usdToGbp);
  const memo = `Quote accepted at ${units} units (${quote.currency}, ${quote.incoterm})`;
  await appendLedger(campaign.id, null, "supplier_quoted_cost", -(goods + freight + sample), memo);
  await appendLedger(campaign.id, null, "uk_import_vat_duty_reserve", -importReserve(goods, freight, quote.incoterm, tax).total, memo);
  await db().update("merch_campaigns", { id: campaign.id }, { accepted_quote_id: updateId });
}

export async function approveQc(campaign: CampaignRow, stage: "sample" | "pre_dispatch"): Promise<void> {
  const snap = await pipelineSnapshot(campaign);
  if (stage === "sample") {
    if (!snap.ctx.hasSampleQcMedia) throw new SupplierError("The factory has not uploaded sample photos yet");
    await db().update("merch_campaigns", { id: campaign.id }, { sample_qc_approved_at: nowIso() });
  } else {
    if (!snap.ctx.hasPreDispatchQcMedia) throw new SupplierError("The factory has not uploaded pre-dispatch QC yet");
    await db().update("merch_campaigns", { id: campaign.id }, { pre_dispatch_qc_approved_at: nowIso() });
  }
}

export async function generatePoReference(campaign: CampaignRow): Promise<string> {
  if (campaign.po_reference) return campaign.po_reference;
  const po = `PO-${new Date().getUTCFullYear()}-${campaign.slug.toUpperCase()}-${randomSlug(3).toUpperCase()}`;
  const set = await db().update("merch_campaigns", { id: campaign.id, po_reference: null }, { po_reference: po });
  return set[0]?.po_reference ?? (await getCampaignById(campaign.id))?.po_reference ?? po;
}

export const payoutSchema = z.object({
  stage: z.enum(["deposit", "balance"]),
  method: z.enum(PAYOUT_METHODS),
  reference: z.string().trim().min(3, "Enter the transfer reference").max(80),
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the payment date"),
});

/** What is due at each stage, computed from the accepted quote and paid units. Never taken from the form. */
export async function settlementDue(campaign: CampaignRow): Promise<{ currency: "GBP" | "USD"; total: number; deposit: number; balance: number } | null> {
  const accepted = await acceptedQuote(campaign);
  if (!accepted) return null;
  const units = (await paidOrders(campaign.id)).reduce((n, o) => n + o.qty, 0);
  const total = supplierTotalMinor(accepted.quote, units);
  const payouts = await db().find("merch_payouts", { campaign_id: campaign.id });
  const paidDeposit = payouts.find((p) => p.stage === "deposit");
  // Once the deposit is recorded the balance is whatever remains, so late orders never break the split.
  const deposit = paidDeposit?.amount_minor ?? splitSettlement(total).deposit;
  return { currency: accepted.quote.currency, total, deposit, balance: Math.max(0, total - deposit) };
}

export async function recordPayout(campaign: CampaignRow, raw: unknown): Promise<PayoutRow> {
  const input = payoutSchema.parse(raw);
  const due = await settlementDue(campaign);
  if (!due) throw new SupplierError("Accept a supplier quote first");
  const snap = await pipelineSnapshot(campaign);
  // Payouts are computed from paid units, so the quantity must be frozen before any transfer is made or recorded.
  if (campaign.status === "live") throw new SupplierError("Close orders before paying the factory, so the quantity and amount are final");
  if (input.stage === "deposit") {
    if (snap.ctx.depositRecorded) throw new SupplierError("The deposit is already recorded");
    const units = (await paidOrders(campaign.id)).reduce((n, o) => n + o.qty, 0);
    if (units < campaign.moq) throw new SupplierError(`Only ${units} of the ${campaign.moq} minimum are paid. Do not pay a bulk deposit below the minimum`);
    if (campaign.sample_first && !snap.ctx.sampleQcApproved) throw new SupplierError("Approve the sample QC before paying the bulk deposit");
  } else {
    if (!snap.ctx.depositRecorded) throw new SupplierError("Record the 50% deposit first");
    if (snap.ctx.balanceRecorded) throw new SupplierError("The balance is already recorded");
    if (!snap.ctx.preDispatchQcApproved) throw new SupplierError("Approve pre-dispatch QC before paying the balance");
  }
  const amount = input.stage === "deposit" ? due.deposit : due.balance;
  const row: PayoutRow = {
    id: newId(), campaign_id: campaign.id, stage: input.stage, amount_minor: amount, currency: due.currency,
    method: input.method, reference: input.reference, paid_on: input.paidOn, created_at: nowIso(),
  };
  await db().insert("merch_payouts", row);
  await appendLedger(campaign.id, null, "supplier_payout", -toPence(amount, due.currency, merchConfig.tax().usdToGbp), `${input.stage} via ${input.method}, ref ${input.reference}`);
  if (input.stage === "deposit") {
    const fresh = await getCampaignById(campaign.id);
    if (fresh && nextStatus(fresh.pipeline_status, fresh.sample_first) === "bulk_deposit_paid") await advancePipeline(fresh, "bulk_deposit_paid", "admin");
  }
  return row;
}

export async function closeCampaign(campaign: CampaignRow): Promise<void> {
  const moved = await db().update("merch_campaigns", { id: campaign.id, status: "live" }, { status: "closed" });
  if (!moved.length) return;
  const margin = await campaignMargin(campaign);
  await appendLedger(campaign.id, null, "platform_cut_net", margin.platform_cut_net, `Snapshot at close: ${margin.units} units`);
  await adapters().complianceExportHook({
    campaignSlug: campaign.slug, societyName: campaign.society_name, title: campaign.title, units: margin.units,
    grossCollectedPence: margin.gross_collected, supplierCostPence: margin.supplier_quoted_cost, flags: [],
  });
}
