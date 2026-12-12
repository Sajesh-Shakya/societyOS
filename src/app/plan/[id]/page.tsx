import Link from "next/link";
import { notFound } from "next/navigation";
import { PlanWorkspace } from "@/components/PlanWorkspace";
import { loadPlan } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const bundle = await loadPlan(id);
  if (!bundle) notFound();
  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <Link href="/" className="text-sm text-blue-700 underline">← Society Ops Autopilot</Link>
      <p className="mt-2 text-xs text-slate-500">
        Shared demo plan · {bundle.plan.university === "imperial" ? "Imperial College Union" : "Exeter Students' Guild"}
      </p>
      <PlanWorkspace bundle={bundle} />
    </main>
  );
}
