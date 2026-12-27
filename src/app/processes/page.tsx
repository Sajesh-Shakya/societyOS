import type { Metadata } from "next";
import Link from "next/link";
import { KeyDateList } from "@/components/processes/ProcessParts";
import { ProcessDirectory } from "@/components/processes/ProcessDirectory";
import { RulesYearNotice, UnionUpdateList } from "@/components/processes/UnionUpdates";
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
    <div className="page py-8 sm:py-12">
      <div>
        <div>
          <p className="eyebrow">Imperial College Union</p>
          <h1 className="page-title mt-1">Union processes</h1>
          <p className="lede">
            The {total} processes a committee runs into over a year, taken from the Union&apos;s knowledge base, the eActivities training and
            the Committee Admin Form. SocOS prepares and tracks them. A committee member always submits in the Union&apos;s own system.
          </p>
        </div>
        <div className="mt-5 flex flex-col gap-x-8 gap-y-2 sm:flex-row">
          <Link href="/year" className="link">
            The whole committee year, date by date
          </Link>
          <Link href="/email" className="link">
            Had a reply from the Union? Read what it means
          </Link>
        </div>
      </div>

      {awaiting ? <RulesYearNotice {...awaiting} /> : null}

      {updates.length > 0 ? (
        <section className="mt-10 max-w-4xl">
          <h2 id="updates-heading" className="text-xl font-semibold">Latest from the Union</h2>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-mute">
            Taken from the Committee Newsletter and checked by a person before it appears here. Each one drops off once its dates have passed.
          </p>
          <UnionUpdateList updates={updates} headingId="updates-heading" />
        </section>
      ) : null}

      {dates.length > 0 ? (
        <section className="mt-10 max-w-4xl">
          <h2 id="dates-heading" className="text-xl font-semibold">Coming up</h2>
          <KeyDateList dates={dates} headingId="dates-heading" />
        </section>
      ) : null}

      <ProcessDirectory
        groups={groups.map(({ area, processes }) => ({
          area,
          label: PROCESS_AREA_LABEL[area],
          processes: processes.map(({ id, title, system, summary, timing, confidence }) => ({ id, title, system, summary, timing, confidence })),
        }))}
      />
    </div>
  );
}
