import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adapters } from "@/modules/merch/adapters";
import { mockSignature } from "@/modules/merch/adapters/payments";
import { formatGbp } from "@/modules/merch/domain/pricing";
import { getCampaignBySlug } from "@/modules/merch/server/campaigns";
import { db } from "@/modules/merch/server/db";
import { MockPay } from "@/modules/merch/ui/CampaignClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sandbox checkout", robots: { index: false } };

/** Sandbox stand-in for the hosted Stripe Checkout page. Only reachable with MOCK_PAYMENTS and a signed link. */
export default async function MockPayPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ order?: string; sig?: string }> }) {
  const { slug } = await params;
  const { order: orderId = "", sig = "" } = await searchParams;
  let mock = false;
  try {
    mock = adapters().payments().mode === "mock";
  } catch {
    mock = false;
  }
  if (!mock || !/^[0-9a-f-]{36}$/.test(orderId) || sig !== mockSignature(orderId)) notFound();
  const campaign = await getCampaignBySlug(slug);
  const order = (await db().find("merch_orders", { id: orderId }))[0];
  if (!campaign || !order || order.campaign_id !== campaign.id) notFound();
  return (
    <main className="px-4 py-10">
      <MockPay orderId={order.id} sig={sig} slug={slug} amount={formatGbp(order.total_pence)} summary={`${campaign.title} · ${order.qty} x ${order.size} · order ${order.ref}`} />
    </main>
  );
}
