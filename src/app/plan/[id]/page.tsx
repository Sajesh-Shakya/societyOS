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
    <main className="mx-auto max-w-[46rem] px-5 pb-24 pt-8">
      <header className="mb-14 flex items-center justify-between text-sm">
        <Link href="/" className="font-medium tracking-tight hover:text-accent">Society Ops</Link>
        <span className="text-mute">{bundle.plan.university === "imperial" ? "Imperial College Union" : "Exeter Students' Guild"}</span>
      </header>
      <PlanWorkspace bundle={bundle} />
    </main>
  );
}
