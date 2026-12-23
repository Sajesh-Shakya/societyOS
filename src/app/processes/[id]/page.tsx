import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeadlineCalculator } from "@/components/processes/DeadlineCalculator";
import { ProcessGuide } from "@/components/processes/ProcessParts";
import { NO_CLOSURES } from "@/domain/calendar/working-days";
import { getProcess } from "@/domain/processes/registry";
import { PROCESS_AREA_LABEL } from "@/domain/processes/types";
import { getRulebook } from "@/domain/rules/registry";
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
  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6 sm:py-12">
      <p className="text-sm">
        <Link href="/processes" className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">All union processes</Link>
      </p>
      <p className="eyebrow mt-6">{rulebook?.name} · {PROCESS_AREA_LABEL[process.area]}</p>
      <h1 className="mt-3 break-words font-serif text-3xl font-medium tracking-tight sm:text-4xl">{process.title}</h1>
      <p className="mt-4 max-w-prose text-lg leading-relaxed">{process.summary}</p>
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <ProcessGuide process={process} />
        <aside className="space-y-4">
          <DeadlineCalculator
            process={{ lead: process.lead, leadVariants: process.leadVariants, responseWorkingDays: process.responseWorkingDays, system: process.system }}
            calendar={rulebook?.calendar ?? NO_CLOSURES}
            today={todayIso()}
          />
          <p className="text-sm leading-relaxed text-mute">
            Society OS does not submit anything. Sign in to track this request for your society and get a reminder before it is due.
          </p>
        </aside>
      </div>
    </div>
  );
}
