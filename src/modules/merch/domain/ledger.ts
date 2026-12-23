/**
 * Margin maths for the platform acting as UK merchant of record. Integer minor units throughout.
 * Every figure here is recomputed server-side from DB rows; nothing is trusted from the browser.
 */
import { priceBreakRebatePence, type CampaignTier } from "./pricing";

export const LEDGER_DISCLAIMER = "Estimate only — confirm HS codes & origin proof with HMRC/customs broker";

export interface TaxAssumptions {
  /** Customs duty in basis points. 0 for qualifying Pakistan-origin HS 61/62 apparel under UK DCTS. */
  dutyBps: number;
  /** UK import VAT in basis points, charged on goods + freight + duty. */
  importVatBps: number;
  /** Estimated card processing: percentage (bps) + fixed pence per successful charge. */
  stripeFeeBps: number;
  stripeFeeFixedPence: number;
  /** GBP per 1 USD, used only to estimate USD quotes. */
  usdToGbp: number;
}

export const DEFAULT_TAX: TaxAssumptions = { dutyBps: 0, importVatBps: 2000, stripeFeeBps: 150, stripeFeeFixedPence: 20, usdToGbp: 0.79 };

export interface SupplierQuote {
  currency: "GBP" | "USD";
  unitMinor: number;
  sampleFeeMinor: number;
  freightMinor: number;
  incoterm: "FOB" | "DDP";
}

const bps = (amount: number, rate: number) => Math.round((amount * rate) / 10_000);

export function estimateStripeFeePence(amountPence: number, tax: Pick<TaxAssumptions, "stripeFeeBps" | "stripeFeeFixedPence"> = DEFAULT_TAX): number {
  return amountPence <= 0 ? 0 : bps(amountPence, tax.stripeFeeBps) + tax.stripeFeeFixedPence;
}

export function toPence(minor: number, currency: "GBP" | "USD", usdToGbp: number): number {
  return currency === "GBP" ? Math.round(minor) : Math.round(minor * usdToGbp);
}

export interface ImportReserve { customsDuty: number; importVat: number; total: number; note: string }

/** UK import VAT + duty reserve on goods + freight. DDP quotes already include it, so the reserve is zero. */
export function importReserve(goodsPence: number, freightPence: number, incoterm: "FOB" | "DDP", tax: TaxAssumptions = DEFAULT_TAX): ImportReserve {
  if (incoterm === "DDP") return { customsDuty: 0, importVat: 0, total: 0, note: "DDP quote: supplier delivers duty and import VAT paid. Confirm this in writing." };
  const customsValue = goodsPence + freightPence;
  const customsDuty = bps(customsValue, tax.dutyBps);
  const importVat = bps(customsValue + customsDuty, tax.importVatBps);
  return { customsDuty, importVat, total: customsDuty + importVat, note: `${tax.dutyBps / 100}% duty (UK DCTS, Pakistan-origin HS 61/62) + ${tax.importVatBps / 100}% import VAT on goods + freight` };
}

export interface MarginInput {
  paidOrders: { qty: number; unitPricePence: number; totalPence: number }[];
  tiers: CampaignTier[];
  quote: SupplierQuote | null;
  tax?: TaxAssumptions;
}

export interface MarginSummary {
  units: number;
  gross_collected: number;
  estimated_stripe_fees: number;
  price_break_rebates: number;
  supplier_goods: number;
  supplier_sample_fee: number;
  supplier_freight: number;
  supplier_quoted_cost: number;
  customs_duty: number;
  import_vat: number;
  uk_import_vat_duty_reserve: number;
  platform_cut_net: number;
  reserve_note: string;
  disclaimer: string;
  quote_missing: boolean;
}

export function computeMargin(input: MarginInput): MarginSummary {
  const tax = input.tax ?? DEFAULT_TAX;
  const units = input.paidOrders.reduce((n, o) => n + o.qty, 0);
  const gross = input.paidOrders.reduce((n, o) => n + o.totalPence, 0);
  const fees = input.paidOrders.reduce((n, o) => n + estimateStripeFeePence(o.totalPence, tax), 0);
  const rebates = priceBreakRebatePence(input.paidOrders, input.tiers);
  const q = input.quote;
  const goods = q ? toPence(q.unitMinor * units, q.currency, tax.usdToGbp) : 0;
  const sample = q ? toPence(q.sampleFeeMinor, q.currency, tax.usdToGbp) : 0;
  const freight = q ? toPence(q.freightMinor, q.currency, tax.usdToGbp) : 0;
  const reserve = q ? importReserve(goods, freight, q.incoterm, tax) : { customsDuty: 0, importVat: 0, total: 0, note: "No supplier quote accepted yet" };
  const supplierCost = goods + sample + freight;
  return {
    units,
    gross_collected: gross,
    estimated_stripe_fees: fees,
    price_break_rebates: rebates,
    supplier_goods: goods,
    supplier_sample_fee: sample,
    supplier_freight: freight,
    supplier_quoted_cost: supplierCost,
    customs_duty: reserve.customsDuty,
    import_vat: reserve.importVat,
    uk_import_vat_duty_reserve: reserve.total,
    platform_cut_net: gross - fees - rebates - supplierCost - reserve.total,
    reserve_note: reserve.note,
    disclaimer: LEDGER_DISCLAIMER,
    quote_missing: !q,
  };
}

/** 50% deposit / 50% pre-dispatch. An odd minor unit goes on the deposit so the two always sum exactly. */
export function splitSettlement(totalMinor: number): { deposit: number; balance: number } {
  const total = Math.max(0, Math.round(totalMinor));
  const deposit = Math.ceil(total / 2);
  return { deposit, balance: total - deposit };
}

/** What the supplier is owed in the quote currency (goods + sample + freight). */
export function supplierTotalMinor(quote: SupplierQuote, units: number): number {
  return quote.unitMinor * units + quote.sampleFeeMinor + quote.freightMinor;
}

export const PAYOUT_METHODS = ["wise", "swift_tt", "payoneer", "worldfirst"] as const;
export type PayoutMethod = (typeof PAYOUT_METHODS)[number];
export const PAYOUT_METHOD_LABEL: Record<PayoutMethod, string> = { wise: "Wise", swift_tt: "SWIFT / TT", payoneer: "Payoneer", worldfirst: "WorldFirst" };

/** Typical students' union finance checks, flagged for the society treasurer. Thresholds are configurable. */
export function unionCostFlags(totalPence: number, thresholds = { poPence: 20_000, budgetPence: 50_000 }): string[] {
  const flags: string[] = [];
  if (totalPence >= thresholds.poPence) flags.push(`Over £${thresholds.poPence / 100}: most unions require a purchase order before committing spend`);
  if (totalPence >= thresholds.budgetPence) flags.push(`Over £${thresholds.budgetPence / 100}: most unions require an approved event/activity budget`);
  return flags;
}

export function formatMinor(minor: number, currency: "GBP" | "USD"): string {
  const abs = Math.abs(Math.round(minor));
  return `${minor < 0 ? "-" : ""}${currency === "GBP" ? "£" : "$"}${Math.floor(abs / 100).toLocaleString("en-GB")}.${String(abs % 100).padStart(2, "0")}`;
}
