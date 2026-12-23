import type { Metadata } from "next";
import { CATALOGUE } from "@/modules/merch/domain/catalogue";
import { formatMinor } from "@/modules/merch/domain/ledger";
import { PIPELINE, STATUS_LABEL, transitionBlocker } from "@/modules/merch/domain/status";
import { paidOrders } from "@/modules/merch/server/campaigns";
import { loadDesignVersionById } from "@/modules/merch/server/designs";
import { pipelineSnapshot, resolveSupplierToken } from "@/modules/merch/server/supplier";
import type { OriginProofPayload, QcMediaPayload, QuotePayload, TrackingPayload } from "@/modules/merch/server/types";
import { FlatSvg } from "@/modules/merch/ui/FlatSvg";
import { SupplierPortal } from "@/modules/merch/ui/SupplierPortal";
import { btnGhost, btnPrimary, card } from "@/modules/merch/ui/shared";

export const dynamic = "force-dynamic";
// The token is a credential: keep it out of search engines and referrer headers.
export const metadata: Metadata = { title: "Supplier portal", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function SupplierPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const resolved = await resolveSupplierToken(token);
  if (!resolved.ok) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-xl font-semibold">{resolved.reason === "expired" ? "This link has expired" : resolved.reason === "revoked" ? "This link was switched off" : "This link is not valid"}</h1>
        <p className="mt-2 text-sm text-mute">Please ask the buyer to send you a new supplier link.</p>
      </div>
    );
  }
  const { campaign, link } = resolved;
  const loaded = await loadDesignVersionById(campaign.design_version_id);
  const snap = await pipelineSnapshot(campaign);
  const orders = await paidOrders(campaign.id);
  const units = orders.reduce((n, o) => n + o.qty, 0);
  const style = loaded ? CATALOGUE[loaded.config.styleId] : null;
  const quotes = snap.updates.filter((u) => u.kind === "quote");
  const lastQuote = quotes[quotes.length - 1]?.payload as QuotePayload | undefined;
  const last = <T,>(kind: string) => snap.updates.filter((u) => u.kind === kind).pop()?.payload as T | undefined;
  const tracking = last<TrackingPayload>("tracking");
  const proof = last<OriginProofPayload>("origin_proof");
  const canAdvance = !!snap.next && snap.next !== "bulk_deposit_paid" && snap.next !== "quoted" && transitionBlocker(campaign.pipeline_status, snap.next, "supplier", snap.ctx) === null;
  const idx = PIPELINE.indexOf(campaign.pipeline_status);
  const steps = PIPELINE.filter((s) => campaign.sample_first || (s !== "sample_in_progress" && s !== "sample_qc_uploaded"));
  return (
    <div className="mx-auto max-w-[820px] px-4 py-6">
      <p className="text-xs font-semibold uppercase tracking-wide text-mute">Supplier portal · {link.label} · no login needed</p>
      <h1 className="mt-1 text-2xl font-serif font-medium tracking-tight">{campaign.title}</h1>
      <p className="mt-1 text-sm">{style?.name} · <strong>{units} pcs paid so far</strong> (minimum {campaign.moq}){campaign.po_reference ? <> · PO <strong className="font-mono">{campaign.po_reference}</strong></> : null}</p>

      <ol className="mt-4 flex flex-wrap gap-1.5" aria-label="Order progress">
        {steps.map((s) => {
          const i = PIPELINE.indexOf(s);
          return <li key={s} aria-current={i === idx ? "step" : undefined} className={`rounded-full px-2.5 py-1 text-xs font-semibold ${i < idx ? "bg-go-soft text-go" : i === idx ? "bg-accent text-white" : "bg-wash text-mute"}`}>{STATUS_LABEL[s]}</li>;
        })}
      </ol>

      {loaded && (
        <section className={`${card} mt-4`}>
          <h2 className="text-base font-semibold">Specification (tech pack v{loaded.version.version})</h2>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(["front", "back"] as const).map((v) => <FlatSvg key={v} config={loaded.config} view={v} artwork={Object.fromEntries(loaded.config.decorations.flatMap((d) => (d.artworkId ? [[d.artworkId, `/api/merch/artwork/${d.artworkId}`]] : [])))} className="h-44 w-full rounded-[3px] border border-line sm:h-64" />)}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <a className={btnPrimary} href={`/api/merch/designs/${loaded.design.slug}/techpack?v=${loaded.version.version}&download=1`}>Tech pack PDF</a>
            <a className={btnGhost} href={`/api/merch/campaigns/${campaign.slug}/sizes?token=${token}`}>Size breakdown CSV</a>
            {loaded.config.decorations.filter((d) => d.artworkId).map((d, i) => <a key={d.id} className={btnGhost} href={`/api/merch/artwork/${d.artworkId}`} download>Original artwork {i + 1}</a>)}
          </div>
        </section>
      )}

      <section className={`${card} my-4 text-sm`} aria-label="Current record">
        <h2 className="text-base font-semibold">On record</h2>
        <p className="mt-2" data-testid="last-quote">{lastQuote ? `Latest quote: ${formatMinor(lastQuote.unitMinor, lastQuote.currency)} per piece, ${lastQuote.incoterm}, sample ${formatMinor(lastQuote.sampleFeeMinor, lastQuote.currency)}, freight ${formatMinor(lastQuote.freightMinor, lastQuote.currency)}, bulk ${lastQuote.leadBulkDays} days${campaign.accepted_quote_id === quotes[quotes.length - 1]?.id ? " (accepted by buyer)" : " (awaiting buyer)"}` : "No quote sent yet."}</p>
        {snap.updates.filter((u) => u.kind === "qc_media").map((u) => {
          const p = u.payload as QcMediaPayload;
          return <p key={u.id}>{p.stage === "sample" ? "Sample" : "Pre-dispatch"} QC: <span className="break-all">{p.url}</span></p>;
        })}
        {tracking && <p>Tracking: {tracking.carrier} {tracking.trackingNumber}, invoice {tracking.invoiceNumber}</p>}
        {proof && <p>Origin proof: {proof.type === "gsp_form_a" ? "GSP Form A" : "Invoice origin declaration"} {proof.reference}, issued {proof.issuedOn}</p>}
        <p className="mt-2 text-mute">Payment: 50% deposit {snap.ctx.depositRecorded ? "paid" : "not yet paid"} · 50% balance {snap.ctx.balanceRecorded ? "paid" : "due after pre-dispatch QC approval"}. Paid by bank transfer (Wise, SWIFT/TT, Payoneer or WorldFirst).</p>
      </section>

      <SupplierPortal token={token} status={campaign.pipeline_status} next={snap.next} canAdvance={canAdvance} sampleFirst={campaign.sample_first} locked={snap.ctx.depositRecorded} />
    </div>
  );
}
