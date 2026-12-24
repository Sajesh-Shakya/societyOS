import type { Metadata } from "next";
import Link from "next/link";
import { MoneyHelper } from "@/components/finance/MoneyHelper";
import { processesByArea } from "@/domain/processes/registry";
import { todayIso } from "@/server/env";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Money helper",
  description: "How an Imperial society should pay for something, who approves it, when it is paid, and what an invoice comes to with VAT.",
};

export default function MoneyPage() {
  const money = processesByArea("imperial").find((g) => g.area === "money")?.processes ?? [];
  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6 sm:py-12">
      <p className="eyebrow">Imperial College Union</p>
      <h1 className="mt-3 font-display text-3xl font-medium tracking-tight sm:text-4xl">Money helper</h1>
      <p className="mt-4 max-w-prose leading-relaxed text-mute">
        Works out the Union&apos;s rules for paying and invoicing from its published guidance. It is worked out on your device: nothing you
        type here is saved or sent. A committee member raises the claim, purchase order or invoice in eActivities.
      </p>
      <MoneyHelper today={todayIso()} />
      {money.length > 0 ? (
        <section aria-labelledby="money-processes" className="mt-10">
          <h2 id="money-processes" className="font-display text-2xl font-medium">Step-by-step guides</h2>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
            {money.map((p) => (
              <li key={p.id}>
                <Link href={`/processes/${p.id}`} className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">{p.title}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
