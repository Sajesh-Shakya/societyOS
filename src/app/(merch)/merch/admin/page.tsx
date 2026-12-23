import type { Metadata } from "next";
import { adapters } from "@/modules/merch/adapters";
import { formatMinor, PAYOUT_METHOD_LABEL, unionCostFlags } from "@/modules/merch/domain/ledger";
import { campaignMargin, paidOrders } from "@/modules/merch/server/campaigns";
import { db, supabaseAdmin } from "@/modules/merch/server/db";
import { loadDesignVersionById } from "@/modules/merch/server/designs";
import { pipelineSnapshot, settlementDue } from "@/modules/merch/server/supplier";
import type { OriginProofPayload, QcMediaPayload, QuotePayload, TrackingPayload } from "@/modules/merch/server/types";
import { AdminDashboard, AdminLogin, type AdminCampaign } from "@/modules/merch/ui/AdminDashboard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

export default async function AdminPage() {
  // Role check happens on the server before any ledger or payout row is read.
  if (!(await adapters().auth.getAdmin())) return <div className="px-4 py-12"><AdminLogin /></div>;
  const rows = (await db().find("merch_campaigns")).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const campaigns: AdminCampaign[] = [];
  for (const c of rows) {
    const [snap, margin, orders, due, links, loaded] = await Promise.all([
      pipelineSnapshot(c), campaignMargin(c), paidOrders(c.id), settlementDue(c), db().find("merch_supplier_links", { campaign_id: c.id }), loadDesignVersionById(c.design_version_id),
    ]);
    const last = <T,>(kind: string) => snap.updates.filter((u) => u.kind === kind).pop()?.payload as T | undefined;
    const tracking = last<TrackingPayload>("tracking");
    const proof = last<OriginProofPayload>("origin_proof");
    campaigns.push({
      id: c.id, slug: c.slug, title: c.title, societyName: c.society_name, status: c.status, pipeline: c.pipeline_status, next: snap.next,
      moq: c.moq, units: orders.reduce((n, o) => n + o.qty, 0), closesAt: c.closes_at, sampleFirst: c.sample_first, po: c.po_reference,
      designSlug: loaded?.design.slug ?? "", designVersion: loaded?.version.version ?? 1, margin, unionFlags: unionCostFlags(margin.gross_collected),
      quotes: snap.updates.filter((u) => u.kind === "quote").map((u) => {
        const q = u.payload as QuotePayload;
        return { id: u.id, at: u.created_at, accepted: c.accepted_quote_id === u.id, summary: `${formatMinor(q.unitMinor, q.currency)}/pc ${q.incoterm}, sample ${formatMinor(q.sampleFeeMinor, q.currency)}, freight ${formatMinor(q.freightMinor, q.currency)}, ${q.leadBulkDays}d bulk` };
      }),
      qc: snap.updates.filter((u) => u.kind === "qc_media").map((u) => ({ ...(u.payload as QcMediaPayload), at: u.created_at })),
      qcApproved: { sample: snap.ctx.sampleQcApproved, preDispatch: snap.ctx.preDispatchQcApproved },
      tracking: tracking ? `${tracking.carrier} ${tracking.trackingNumber}, invoice ${tracking.invoiceNumber}` : null,
      originProof: proof ? `${proof.type === "gsp_form_a" ? "GSP Form A" : "Invoice origin declaration"} ${proof.reference} (${proof.issuedOn})` : null,
      due: due ? { currency: due.currency, deposit: due.deposit, balance: due.balance } : null,
      payouts: snap.payouts.map((p) => ({ stage: p.stage, amount: formatMinor(p.amount_minor, p.currency), method: PAYOUT_METHOD_LABEL[p.method], reference: p.reference, paidOn: p.paid_on })),
      links: links.map((l) => ({ id: l.id, label: l.label, expiresAt: l.expires_at, revoked: !!l.revoked_at })),
    });
  }
  let sandbox = false;
  try {
    sandbox = adapters().payments().mode === "mock";
  } catch {
    sandbox = false;
  }
  return <div className="mx-auto max-w-page px-4 sm:px-6 py-6"><AdminDashboard campaigns={campaigns} sandbox={sandbox} storeMode={supabaseAdmin() ? "Supabase" : "in-memory (dev)"} /></div>;
}
