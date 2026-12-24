import type { Metadata } from "next";
import Link from "next/link";
import { KeyDateList } from "@/components/processes/ProcessParts";
import { ProcessDirectory } from "@/components/processes/ProcessDirectory";
import { processesByArea, upcomingKeyDates } from "@/domain/processes/registry";
import { PROCESS_AREA_LABEL } from "@/domain/processes/types";
import { todayIso } from "@/server/env";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Union processes",
  description: "Every Imperial College Union process a committee has to follow: where it goes, how far ahead, and what gets it sent back.",
};

const UNIVERSITY = "imperial";

export default function ProcessesPage() {
  const groups = processesByArea(UNIVERSITY);
  const dates = upcomingKeyDates(UNIVERSITY, todayIso(), 6);
  const total = groups.reduce((n, g) => n + g.processes.length, 0);
  return (
    <div className="page py-6 sm:py-8">
      <div className="bento lg:grid-cols-3">
        <div className="tile lg:col-span-2">
          <p className="eyebrow">Imperial College Union</p>
          <h1 className="page-title mt-2">Union processes</h1>
          <p className="mt-4 max-w-prose leading-relaxed text-mute">
            The {total} processes a committee runs into over a year, taken from the Union&apos;s knowledge base, the eActivities training and
            the Committee Admin Form. Society OS prepares and tracks them. A committee member always submits in the Union&apos;s own system.
          </p>
        </div>
        <div className="tile-sky flex flex-col gap-3">
          <Link href="/year" className="font-semibold underline decoration-ink/30 underline-offset-4 hover:decoration-ink">
            The whole committee year, date by date
          </Link>
          <Link href="/email" className="font-semibold underline decoration-ink/30 underline-offset-4 hover:decoration-ink">
            Had a reply from the Union? Read what it means
          </Link>
        </div>
      </div>

      {dates.length > 0 ? (
        <section className="tile mt-3 sm:mt-4">
          <h2 id="dates-heading" className="tile-title text-2xl">Coming up</h2>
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
