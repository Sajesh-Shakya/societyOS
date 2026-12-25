import type { Metadata } from "next";
import Link from "next/link";
import { KeyDateList } from "@/components/processes/ProcessParts";
import { RulesYearNotice, UnionUpdateList } from "@/components/processes/UnionUpdates";
import { ConfidenceBadge } from "@/components/ui/badges";
import { processesByArea, upcomingKeyDates } from "@/domain/processes/registry";
import { PROCESS_AREA_LABEL } from "@/domain/processes/types";
import { currentUpdates, rulesAwaitingCheck } from "@/domain/union-updates";
import { todayIso } from "@/server/env";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Union processes",
  description: "Every Imperial College Union process a committee has to follow: where it goes, how far ahead, and what gets it sent back.",
};

const UNIVERSITY = "imperial";

export default function ProcessesPage() {
  const groups = processesByArea(UNIVERSITY);
  const today = todayIso();
  const dates = upcomingKeyDates(UNIVERSITY, today, 6);
  const updates = currentUpdates(UNIVERSITY, today);
  const awaiting = rulesAwaitingCheck(UNIVERSITY, today);
  const total = groups.reduce((n, g) => n + g.processes.length, 0);
  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6 sm:py-12">
      <p className="eyebrow">Imperial College Union</p>
      <h1 className="mt-3 font-serif text-3xl font-medium tracking-tight sm:text-4xl">Union processes</h1>
      <p className="mt-4 max-w-prose leading-relaxed text-mute">
        The {total} processes a committee runs into over a year, taken from the Union&apos;s knowledge base, the eActivities training and
        the Committee Admin Form. Society OS prepares and tracks them. A committee member always submits in the Union&apos;s own system.
      </p>

      {awaiting ? <RulesYearNotice {...awaiting} /> : null}

      {updates.length > 0 ? (
        <section className="mt-10">
          <h2 id="updates-heading" className="font-serif text-2xl font-medium">Latest from the Union</h2>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-mute">
            Taken from the Committee Newsletter and checked by a person before it appears here. Each one drops off once its dates have passed.
          </p>
          <UnionUpdateList updates={updates} headingId="updates-heading" />
        </section>
      ) : null}

      {dates.length > 0 ? (
        <section className="mt-10">
          <h2 id="dates-heading" className="font-serif text-2xl font-medium">Coming up</h2>
          <KeyDateList dates={dates} headingId="dates-heading" />
          <p className="mt-3">
            <Link href="/year" className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">
              The whole committee year, date by date
            </Link>
          </p>
          <p className="mt-2">
            <Link href="/email" className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">
              Had a reply from the Union? Read what it means
            </Link>
          </p>
        </section>
      ) : null}

      {groups.map(({ area, processes }) => (
        <section key={area} aria-labelledby={`area-${area}`} className="mt-10">
          <h2 id={`area-${area}`} className="font-serif text-2xl font-medium">{PROCESS_AREA_LABEL[area]}</h2>
          {area === "money" ? (
            <p className="mt-2">
              <Link href="/money" className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">
                Money helper: how to pay, who approves, when it is paid
              </Link>
            </p>
          ) : null}
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {processes.map((p) => (
              <li key={p.id} className="py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                  <Link href={`/processes/${p.id}`} className="text-lg font-semibold underline decoration-ink/30 underline-offset-4 hover:decoration-ink">
                    {p.title}
                  </Link>
                  <span className="text-sm text-mute">{p.system}</span>
                </div>
                <p className="mt-1 max-w-prose leading-relaxed">{p.summary}</p>
                <p className="mt-1 max-w-prose text-sm text-mute">{p.timing}</p>
                {p.confidence === "policy-check" ? <p className="mt-2"><ConfidenceBadge confidence="policy-check" /></p> : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
