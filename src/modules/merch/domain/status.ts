/** Supplier pipeline state machine. Forward-only, one step at a time, with payment gates. */
export const PIPELINE = [
  "quote_requested", "quoted", "sample_in_progress", "sample_qc_uploaded", "bulk_deposit_paid",
  "in_production", "pre_dispatch_qc_uploaded", "shipped", "delivered",
] as const;
export type PipelineStatus = (typeof PIPELINE)[number];

export const STATUS_LABEL: Record<PipelineStatus, string> = {
  quote_requested: "Quote requested",
  quoted: "Quoted",
  sample_in_progress: "Sample in progress",
  sample_qc_uploaded: "Sample QC uploaded",
  bulk_deposit_paid: "Bulk deposit paid (50%)",
  in_production: "In production",
  pre_dispatch_qc_uploaded: "Pre-dispatch QC uploaded",
  shipped: "Shipped",
  delivered: "Delivered",
};

export interface PipelineContext {
  sampleFirst: boolean;
  hasQuote: boolean;
  quoteAccepted: boolean;
  hasSampleQcMedia: boolean;
  sampleQcApproved: boolean;
  hasPreDispatchQcMedia: boolean;
  preDispatchQcApproved: boolean;
  depositRecorded: boolean;
  balanceRecorded: boolean;
  hasTracking: boolean;
  hasOriginProof: boolean;
}

/** The step after `from`. Campaigns without a sample-first flag skip the two sample steps. */
export function nextStatus(from: PipelineStatus, sampleFirst: boolean): PipelineStatus | null {
  if (from === "quoted" && !sampleFirst) return "bulk_deposit_paid";
  return PIPELINE[PIPELINE.indexOf(from) + 1] ?? null;
}

export type Actor = "supplier" | "admin";

/** Returns null when the move is allowed, otherwise the reason it is blocked. */
export function transitionBlocker(from: PipelineStatus, to: PipelineStatus, actor: Actor, ctx: PipelineContext): string | null {
  if (nextStatus(from, ctx.sampleFirst) !== to) return `Cannot move from "${STATUS_LABEL[from]}" to "${STATUS_LABEL[to]}"`;
  switch (to) {
    case "quoted":
      return ctx.hasQuote ? null : "Submit a quote first";
    case "sample_in_progress":
      return ctx.quoteAccepted ? null : "Waiting for the buyer to accept the quote";
    case "sample_qc_uploaded":
      return ctx.hasSampleQcMedia ? null : "Add at least one sample photo or video link first";
    case "bulk_deposit_paid":
      if (actor !== "admin") return "The 50% deposit is confirmed by the buyer, not the factory";
      if (!ctx.quoteAccepted) return "Accept a supplier quote first";
      if (ctx.sampleFirst && !ctx.sampleQcApproved) return "Approve the sample QC first";
      return ctx.depositRecorded ? null : "Record the deposit payment reference first";
    case "in_production":
      return null;
    case "pre_dispatch_qc_uploaded":
      return ctx.hasPreDispatchQcMedia ? null : "Add at least one pre-dispatch QC photo or video link first";
    case "shipped":
      if (!ctx.preDispatchQcApproved) return "Waiting for the buyer to approve pre-dispatch QC";
      if (!ctx.balanceRecorded) return "Waiting for the 50% pre-dispatch balance payment";
      if (!ctx.hasTracking) return "Enter the carrier and tracking number first";
      return ctx.hasOriginProof ? null : "Enter the UK DCTS proof of origin (invoice declaration or GSP Form A) first";
    case "delivered":
      return actor === "admin" ? null : "Delivery is confirmed by the buyer, not the factory";
    default:
      return "Unknown status";
  }
}
