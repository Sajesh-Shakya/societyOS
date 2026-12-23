import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adapters } from "@/modules/merch/adapters";
import { BRAND } from "@/modules/merch/config";
import { CATALOGUE, isOneSize } from "@/modules/merch/domain/catalogue";
import { formatGbp } from "@/modules/merch/domain/pricing";
import { getCampaignBySlug, paidOrders, toPublicCampaign } from "@/modules/merch/server/campaigns";
import { loadDesignVersionById } from "@/modules/merch/server/designs";
import { OrderForm } from "@/modules/merch/ui/CampaignClient";
import { FlatSvg } from "@/modules/merch/ui/FlatSvg";
import { card } from "@/modules/merch/ui/shared";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Group buy" };

export default async function CampaignPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ paid?: string; cancelled?: string }> }) {
  const row = await getCampaignBySlug((await params).slug);
  const loaded = row ? await loadDesignVersionById(row.design_version_id) : null;
  if (!row || !loaded) notFound();
  const sp = await searchParams;
  const paid = await paidOrders(row.id);
  const confirmed = !!sp.paid && paid.some((o) => o.id === sp.paid || o.ref === sp.paid);
  const style = CATALOGUE[loaded.config.styleId];
  // Only the aggregate projection leaves the server: no buyer names, emails or personalisation.
  const c = toPublicCampaign(row, paid, loaded.config.styleId);
  let sandbox = false;
  try {
    sandbox = adapters().payments().mode === "mock";
  } catch {
    sandbox = false;
  }
  const artwork = Object.fromEntries(loaded.config.decorations.flatMap((d) => (d.artworkId ? [[d.artworkId, `/api/merch/artwork/${d.artworkId}`]] : [])));
  const days = Math.max(0, Math.ceil((new Date(c.closesAt).getTime() - Date.now()) / 86_400_000));
  return (
    <div className="mx-auto grid max-w-[1100px] gap-5 px-4 py-6 lg:grid-cols-[1fr_400px]">
      <div>
        {sp.paid && (confirmed
          ? <p role="status" className="mb-4 rounded-[3px] border border-go/30 bg-go-soft px-3 py-2 text-sm font-semibold text-go">Payment received. Your order is in the batch.</p>
          : <p role="status" className="mb-4 rounded-[3px] border border-line bg-wash px-3 py-2 text-sm">We are confirming your payment. Refresh this page in a minute to see your order in the batch.</p>)}
        {sp.cancelled && <p role="status" className="mb-4 rounded-[3px] border border-line bg-wash px-3 py-2 text-sm">Checkout cancelled. You have not been charged.</p>}
        <p className="text-xs font-semibold uppercase tracking-wide text-mute">{c.societyName} · group buy</p>
        <h1 className="mt-1 text-2xl font-serif font-medium tracking-tight sm:text-4xl">{c.title}</h1>
        <div className="mt-4 grid grid-cols-2 gap-3">
          {(["front", "back"] as const).map((v) => (
            <figure key={v} className="rounded-[4px] border border-line bg-card p-2"><FlatSvg config={loaded.config} view={v} artwork={artwork} className="h-52 w-full sm:h-80" /></figure>
          ))}
        </div>
        <p className="mt-3 text-sm text-mute">{style.name} · {loaded.config.fabric.composition}{loaded.config.fabric.gsm ? ` · ${loaded.config.fabric.gsm} GSM` : ""}</p>
      </div>

      <div className="space-y-4">
        <section className={card} aria-label="Batch progress">
          <div className="flex items-baseline justify-between">
            <p className="text-3xl font-semibold" data-testid="price">{formatGbp(c.currentPricePence)}</p>
            <p className="text-sm font-semibold" data-testid="moq-count">{c.units} of {c.moq} ordered</p>
          </div>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-wash" role="progressbar" aria-valuemin={0} aria-valuemax={c.moq} aria-valuenow={Math.min(c.units, c.moq)} aria-label="Minimum order progress">
            <div className={`h-full rounded-full ${c.reached ? "bg-go" : "bg-accent"}`} style={{ width: `${c.pct}%` }} />
          </div>
          <p className="mt-2 text-sm" data-testid="moq-status">
            {c.reached ? "Minimum reached. This batch is going to production." : `${c.remaining} more needed to hit the minimum of ${c.moq}. If it is not reached, everyone is refunded in full.`}
          </p>
          {c.nextBreak && <p className="mt-1 text-sm text-mute">Price drops to {formatGbp(c.nextBreak.unitPricePence)} for everyone at {c.nextBreak.minQty} units.</p>}
          <ul className="mt-3 flex flex-wrap gap-2 text-xs">
            {c.tiers.map((t) => (
              <li key={t.minQty} className={`rounded-full border px-2.5 py-1 font-semibold ${t.unitPricePence === c.currentPricePence ? "border-accent bg-accent text-white" : "border-line"}`}>{t.minQty}+ · {formatGbp(t.unitPricePence)}</li>
            ))}
          </ul>
          <p className="mt-3 text-sm"><strong>{c.open ? `${days} day${days === 1 ? "" : "s"} left` : "Closed"}</strong> · orders close {new Date(c.closesAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" })}</p>
          {c.sampleFirst && <p className="mt-2 rounded-[3px] bg-wash px-3 py-2 text-xs"><strong>Sample first:</strong> a physical sample is made and approved before the bulk order is paid for.</p>}
        </section>
        <OrderForm campaign={c} oneSize={isOneSize(style)} sandbox={sandbox} />
        <p className="text-xs text-mute">Sold by {BRAND.merchantOfRecord}, the UK merchant of record. Made to order in Sialkot, Pakistan. Typical delivery is 5 to 7 weeks after the batch closes.</p>
      </div>
    </div>
  );
}
