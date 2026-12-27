import type { Metadata } from "next";
import Link from "next/link";
import { YearPlanView } from "@/components/processes/YearPlanView";
import { getProcess } from "@/domain/processes/registry";
import { yearPlan } from "@/domain/processes/year";
import { todayIso } from "@/server/env";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "The committee year",
  description: "Every date Imperial College Union sets for a society committee this year, and what is handed to the next committee.",
};

export default function YearPage() {
  const plan = yearPlan("imperial", todayIso());
  const handover = getProcess("imperial.handover");
  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6 sm:py-12">
      <p className="eyebrow">Imperial College Union</p>
      <h1 className="mt-3 font-display text-3xl font-medium tracking-tight sm:text-4xl">The committee year {plan.year.label}</h1>
      <p className="mt-4 max-w-prose leading-relaxed text-mute">
        Everything the Union asks of a committee between taking office on 1 August and handing over on 31 July, in date order.{" "}
        <Link href="/app" className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">Sign in</Link>{" "}
        to see which of these your society has already dealt with and to prepare a handover document.
      </p>
      <YearPlanView plan={plan} />
      {handover ? (
        <section aria-labelledby="year-handover" className="mt-10">
          <h2 id="year-handover" className="font-display text-2xl font-medium">Handing over</h2>
          <p className="mt-2 max-w-prose leading-relaxed text-mute">{handover.summary}</p>
          <ul className="mt-3 max-w-prose list-disc space-y-1 pl-5 leading-relaxed">
            {handover.steps.map((s) => <li key={s}>{s}</li>)}
          </ul>
          <p className="mt-3">
            <Link href="/processes/imperial.handover" className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">Handover guide</Link>
          </p>
        </section>
      ) : null}
    </div>
  );
}
