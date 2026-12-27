import Link from "next/link";
import { ConfidenceBadge, SourceLink } from "@/components/ui/badges";
import type { RequestState } from "@/domain/processes/request";
import type { KeyDate, ProcessDefinition } from "@/domain/processes/types";
import { formatLongDate } from "@/domain/rules/presets";

const STATE_LABEL: Record<RequestState, string> = {
  "no-date": "Preparing",
  "on-track": "On track",
  "due-soon": "Submit soon",
  late: "Late",
  waiting: "Waiting for the union",
  chase: "Chase the union",
  act: "Changes requested",
  done: "Done",
};

const STATE_STYLE: Record<RequestState, string> = {
  "no-date": "border-line bg-wash text-ink",
  "on-track": "border-go/40 bg-go-soft text-go",
  "due-soon": "border-warn/40 bg-warn-soft text-warn",
  late: "border-stop/40 bg-stop-soft text-stop",
  waiting: "border-line bg-wash text-ink",
  chase: "border-stop/40 bg-stop-soft text-stop",
  act: "border-warn/40 bg-warn-soft text-warn",
  done: "border-go/40 bg-go-soft text-go",
};

export function RequestStatePill({ state }: { state: RequestState }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-sm font-semibold ${STATE_STYLE[state]}`}>
      <span aria-hidden className="h-2 w-2 rounded-full bg-current" />
      {STATE_LABEL[state]}
    </span>
  );
}

export function KeyDateList({ dates, headingId }: { dates: readonly KeyDate[]; headingId: string }) {
  return (
    <ul aria-labelledby={headingId} className="mt-3 divide-y divide-line border-y border-line">
      {dates.map((k) => (
        <li key={k.id} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[13rem_1fr]">
          <p className="font-semibold">
            <time dateTime={k.date}>{formatLongDate(k.date)}</time>
            {k.endDate ? <> to <time dateTime={k.endDate}>{formatLongDate(k.endDate)}</time></> : null}
          </p>
          <div className="min-w-0">
            <p className="font-medium">
              {k.processId ? (
                <Link href={`/processes/${k.processId}`} className="underline decoration-ink/30 underline-offset-4 hover:decoration-ink">{k.title}</Link>
              ) : k.title}
            </p>
            <p className="text-sm text-mute">{k.action}</p>
            {k.confidence === "policy-check" ? <p className="mt-1"><ConfidenceBadge confidence="policy-check" /></p> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Everything the union publishes about one process. All text and links are constants from this repository. */
export function ProcessGuide({ process }: { process: ProcessDefinition }) {
  return (
    <div className="space-y-8">
      <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        <div>
          <dt className="eyebrow">Where it goes</dt>
          <dd className="mt-1">
            {process.submitUrl ? (
              <a href={process.submitUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">
                {process.system}<span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : process.system}
          </dd>
        </div>
        <div>
          <dt className="eyebrow">Who submits</dt>
          <dd className="mt-1">{process.whoSubmits}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="eyebrow">Timing</dt>
          <dd className="mt-1">{process.timing}</dd>
        </div>
      </dl>

      <section aria-labelledby="steps-heading">
        <h2 id="steps-heading" className="font-display text-2xl font-medium">Steps</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 leading-relaxed marker:font-semibold">
          {process.steps.map((s) => <li key={s}>{s}</li>)}
        </ol>
      </section>

      {process.watchOuts?.length ? (
        <section aria-labelledby="watch-heading">
          <h2 id="watch-heading" className="font-display text-2xl font-medium">What gets it sent back</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed">
            {process.watchOuts.map((s) => <li key={s}>{s}</li>)}
          </ul>
        </section>
      ) : null}

      {process.followUps?.length ? (
        <section aria-labelledby="follow-heading">
          <h2 id="follow-heading" className="font-display text-2xl font-medium">Still owed after approval</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed">
            {process.followUps.map((s) => <li key={s}>{s}</li>)}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="sources-heading">
        <h2 id="sources-heading" className="font-display text-2xl font-medium">Sources</h2>
        <p className="mt-2"><ConfidenceBadge confidence={process.confidence} /></p>
        <ul className="mt-3 space-y-1">
          {process.sources.map((s) => <li key={s.url}><SourceLink source={s} /></li>)}
        </ul>
      </section>
    </div>
  );
}
