import type { Size } from "../domain/catalogue";
import type { PayoutMethod, SupplierQuote } from "../domain/ledger";
import type { CampaignTier } from "../domain/pricing";
import type { PipelineStatus } from "../domain/status";

export interface DesignRow { id: string; slug: string; name: string; style_id: string; edit_key_hash: string; latest_version: number; created_at: string }
export interface DesignVersionRow {
  id: string; design_id: string; version: number; schema_version: number; config: unknown;
  preview_front_path: string | null; preview_back_path: string | null; created_at: string;
}
export interface ArtworkRow { id: string; storage_path: string; original_filename: string; mime: string; bytes: number; sha256: string; created_at: string }
export type CampaignStatus = "live" | "closed" | "cancelled";
export interface CampaignRow {
  id: string; slug: string; design_id: string; design_version_id: string; title: string; society_name: string;
  moq: number; max_units: number; closes_at: string; sample_first: boolean; price_tiers: CampaignTier[];
  status: CampaignStatus; pipeline_status: PipelineStatus; po_reference: string | null; accepted_quote_id: string | null;
  sample_qc_approved_at: string | null; pre_dispatch_qc_approved_at: string | null; created_at: string;
}
export type OrderStatus = "pending" | "paid" | "cancelled";
export interface OrderRow {
  id: string; campaign_id: string; ref: string; buyer_name: string; buyer_email: string; size: Size; qty: number;
  sleeve_initials: string; back_name: string; unit_price_pence: number; total_pence: number; status: OrderStatus;
  payment_provider: string | null; payment_ref: string | null; paid_at: string | null; created_at: string;
}
export interface PaymentEventRow { event_id: string; provider: string; order_id: string; created_at: string }
export type LedgerKind = "gross_collected" | "estimated_stripe_fees" | "supplier_quoted_cost" | "uk_import_vat_duty_reserve" | "supplier_payout" | "platform_cut_net";
export interface LedgerRow { id: string; campaign_id: string; order_id: string | null; kind: LedgerKind; amount_pence: number; memo: string; created_at: string }
export interface SupplierLinkRow { id: string; campaign_id: string; token_hash: string; label: string; expires_at: string; revoked_at: string | null; created_at: string }

export type QuotePayload = SupplierQuote & { leadSampleDays: number; leadBulkDays: number; note: string };
export interface QcMediaPayload { stage: "sample" | "pre_dispatch"; url: string; note: string }
export interface TrackingPayload { carrier: string; trackingNumber: string; invoiceNumber: string }
export interface OriginProofPayload { type: "invoice_declaration" | "gsp_form_a"; reference: string; issuedOn: string }
export interface StatusPayload { from: PipelineStatus; to: PipelineStatus }
export type SupplierUpdateKind = "quote" | "qc_media" | "tracking" | "origin_proof" | "status";
export interface SupplierUpdateRow {
  id: string; campaign_id: string; link_id: string | null; actor: "supplier" | "admin"; kind: SupplierUpdateKind;
  payload: QuotePayload | QcMediaPayload | TrackingPayload | OriginProofPayload | StatusPayload; created_at: string;
}
export interface PayoutRow {
  id: string; campaign_id: string; stage: "deposit" | "balance"; amount_minor: number; currency: "GBP" | "USD";
  method: PayoutMethod; reference: string; paid_on: string; created_at: string;
}

export interface Tables {
  merch_designs: DesignRow;
  merch_design_versions: DesignVersionRow;
  merch_artwork: ArtworkRow;
  merch_campaigns: CampaignRow;
  merch_orders: OrderRow;
  merch_payment_events: PaymentEventRow;
  merch_ledger_entries: LedgerRow;
  merch_supplier_links: SupplierLinkRow;
  merch_supplier_updates: SupplierUpdateRow;
  merch_payouts: PayoutRow;
}
export type TableName = keyof Tables;
