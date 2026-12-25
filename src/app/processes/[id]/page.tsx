import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeadlineCalculator } from "@/components/processes/DeadlineCalculator";
import { ProcessGuide } from "@/components/processes/ProcessParts";
import { RulesYearNotice, UnionUpdateList } from "@/components/processes/UnionUpdates";
import { NO_CLOSURES } from "@/domain/calendar/working-days";
import { formsForProcess } from "@/domain/forms/registry";
import { getProcess } from "@/domain/processes/registry";
import { PROCESS_AREA_LABEL } from "@/domain/processes/types";
import { getRulebook } from "@/domain/rules/registry";
import { currentUpdates, rulesAwaitingCheck } from "@/domain/union-updates";
import { todayIso } from "@/server/env";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const process = getProcess(decodeURIComponent((await params).id));
  return process ? { title: process.title, description: process.summary } : { title: "Process not found" };
}

export default async function ProcessPage({ params }: Props) {
  const process = getProcess(decodeURIComponent((await params).id));
  if (!process) notFound();
  const rulebook = getRulebook(process.universityId);
  const forms = formsForProcess(process.id);
  const today = todayIso();
  const updates = currentUpdates(process.universityId, today, process.id);
  const awaiting = rulesAwaitingCheck(process.universityId, today);
  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6 sm:py-12">
      <p className="text-sm">
        <Link href="/processes" className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">All union processes</Link>
      </p>
      <p className="eyebrow mt-6">{rulebook?.name} · {PROCESS_AREA_LABEL[process.area]}</p>
      <h1 className="mt-3 break-words font-serif text-3xl font-medium tracking-tight sm:text-4xl">{process.title}</h1>
      <p className="mt-4 max-w-prose text-lg leading-relaxed">{process.summary}</p>
      {awaiting ? <RulesYearNotice {...awaiting} /> : null}
      {updates.length > 0 ? (
        <section className="mt-8">
          <h2 id="updates-heading" className="font-serif text-2xl font-medium">Latest from the Union</h2>
          <UnionUpdateList updates={updates} headingId="updates-heading" linkProcess={false} />
        </section>
      ) : null}
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <ProcessGuide process={process} />
        <aside className="space-y-4">
          <DeadlineCalculator
            process={{ lead: process.lead, leadVariants: process.leadVariants, cutoffs: process.cutoffs, responseWorkingDays: process.responseWorkingDays, system: process.system }}
            calendar={rulebook?.calendar ?? NO_CLOSURES}
            today={today}
          />
          {forms.length > 0 ? (
            <section aria-labelledby="forms-heading" className="card p-4 sm:p-5">
              <h2 id="forms-heading" className="font-serif text-xl font-medium">Prepare the form</h2>
              <p className="mt-2 text-sm leading-relaxed text-mute">See every question before you start and get a sheet to copy across.</p>
              <ul className="mt-3 space-y-2">
                {forms.map((f) => (
                  <li key={f.id}>
                    <Link href={`/forms/${f.id}`} className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">{f.title}</Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <p className="text-sm leading-relaxed text-mute">
            Society OS does not submit anything. Sign in to track this request for your society and get a reminder before it is due.
          </p>
        </aside>
      </div>
    </div>
  );
}
