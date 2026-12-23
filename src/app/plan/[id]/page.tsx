import { siteUrl } from "@/site";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlanWorkspace } from "@/components/plan/PlanWorkspace";
import { loadDemoPlan } from "@/server/store/demo";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Event plan", robots: { index: false, follow: false } };

export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const plan = await loadDemoPlan(id);
  if (!plan) notFound();
  return <PlanWorkspace planId={plan.id} initial={plan.content} today={new Date().toISOString().slice(0, 10)} origin={siteUrl()} />;
}
