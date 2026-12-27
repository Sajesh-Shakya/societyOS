import Link from "next/link";
import { SourceLink } from "@/components/ui/badges";
import { getProcess } from "@/domain/processes/registry";
import { formatLongDate } from "@/domain/rules/presets";
import { UPDATE_KIND_LABEL, type UnionUpdate } from "@/domain/union-updates";

const day = (iso: string) => <time dateTime={iso}>{formatLongDate(iso)}</time>;

/** What the union has announced that still applies. Every line is the union's own words with a link to them. */
export function UnionUpdateList({ updates, headingId, linkProcess = true }: { updates: readonly UnionUpdate[]; headingId: string; linkProcess?: boolean }) {
  return (
    <ul aria-labelledby={headingId} className="mt-3 divide-y divide-line border-y border-line">
      {updates.map((u) => {
        const process = linkProcess && u.processId ? getProcess(u.processId) : undefined;
        return (
          <li key={u.id} className="py-4">
            <p className="text-sm text-mute">
              {UPDATE_KIND_LABEL[u.kind]} · announced {day(u.publishedOn)}
            </p>
            <p className="mt-1 font-semibold">{u.title}</p>
            {u.dueBy || u.appliesFrom ? (
              <p className="mt-1">
                {u.dueBy ? <>Act by {day(u.dueBy)}. </> : null}
                {u.appliesFrom ? <>Covers {day(u.appliesFrom)}{u.appliesTo && u.appliesTo !== u.appliesFrom ? <> to {day(u.appliesTo)}</> : null}.</> : null}
              </p>
            ) : null}
            <blockquote className="mt-2 max-w-prose border-l-2 border-line pl-3 leading-relaxed text-mute">{u.quote}</blockquote>
            <p className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
              <SourceLink source={{ title: u.sourceTitle, url: u.sourceUrl }} />
              {process ? (
                <Link href={`/processes/${process.id}`} className="text-sm text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">
                  Process: {process.title}
                </Link>
              ) : null}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** Shown from 1 August until the standing rules have been re-read for the new academic year. */
export function RulesYearNotice({ checkedFor, current }: { checkedFor: string; current: string }) {
  return (
    <p role="note" className="mt-6 max-w-prose rounded-[3px] border border-warn/40 bg-warn-soft px-4 py-3 leading-relaxed text-warn">
      These processes were last checked against the Union&apos;s pages for {checkedFor}. They have not been re-checked for {current} yet, so
      confirm lead times and dates with the Union before you rely on them.
    </p>
  );
}
