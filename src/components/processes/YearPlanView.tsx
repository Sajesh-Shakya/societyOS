import Link from "next/link";
import { ConfidenceBadge } from "@/components/ui/badges";
import { trackingDate, YEAR_STATE_LABEL, type YearItemState, type YearPlan } from "@/domain/processes/year";
import { formatLongDate } from "@/domain/rules/presets";

const STYLE: Record<YearItemState, string> = {
  done: "border-go/40 bg-go-soft text-go",
  tracked: "border-line bg-wash text-ink",
  missed: "border-stop/40 bg-stop-soft text-stop",
  "due-soon": "border-warn/40 bg-warn-soft text-warn",
  upcoming: "border-line bg-wash text-ink",
  passed: "border-line bg-wash text-mute",
};

const link = "underline decoration-ink/30 underline-offset-4 hover:decoration-ink";

/**
 * The committee year as a list. With `societyId` each row links to the society's own request, or
 * offers to track one; without it the rows link to the public guides.
 */
export function YearPlanView({ plan, societyId, canTrack = false }: { plan: YearPlan; societyId?: string; canTrack?: boolean }) {
  const requestHref = (id: string) => `/app/s/${societyId}/requests/${id}`;
  // The deadline goes with it, so the new request is reminded about and counts against this date.
  const trackHref = (processId: string, neededBy?: string | null) =>
    `/app/s/${societyId}/requests/new?process=${encodeURIComponent(processId)}${neededBy ? `&neededBy=${neededBy}` : ""}`;
  return (
    <>
      <section aria-labelledby="year-dates" className="mt-10">
        <h2 id="year-dates" className="font-serif text-2xl font-medium">The Union&apos;s dates for {plan.year.label}</h2>
        {societyId && plan.needDeadline.length > 0 ? (
          <div className="mt-3 max-w-prose rounded-[3px] border border-warn/40 bg-warn-soft p-3 text-sm">
            <p className="font-semibold">Which deadline are these for?</p>
            <p className="mt-1">
              These requests have no date, and the Union has more than one deadline for them this year, so they are not counted against any date below. Open each one and set the date you need it for to the deadline it is for.
            </p>
            <ul className="mt-2 list-disc pl-5">
              {plan.needDeadline.map(({ requestId, process }) => (
                <li key={requestId}><Link href={requestHref(requestId)} className={link}>{process.title}</Link></li>
              ))}
            </ul>
          </div>
        ) : null}
        {plan.datesMissing ? (
          <p className="mt-3 max-w-prose leading-relaxed text-mute">
            The Union&apos;s dates for {plan.year.label} are not in Society OS yet. Check the Union&apos;s website for this year&apos;s deadlines.
          </p>
        ) : (
          <ul aria-labelledby="year-dates" className="mt-3 divide-y divide-line border-y border-line">
            {plan.items.map(({ keyDate: k, state, requestId }) => (
              <li key={k.id} className="grid gap-x-6 gap-y-2 py-4 sm:grid-cols-[13rem_1fr_auto] sm:items-start">
                <p className="font-semibold">
                  <time dateTime={k.date}>{formatLongDate(k.date)}</time>
                  {k.endDate ? <> to <time dateTime={k.endDate}>{formatLongDate(k.endDate)}</time></> : null}
                </p>
                <div className="min-w-0">
                  <p className="font-medium">
                    {k.processId ? <Link href={`/processes/${k.processId}`} className={link}>{k.title}</Link> : k.title}
                  </p>
                  <p className="text-sm text-mute">{k.action}</p>
                  {k.confidence === "policy-check" ? <p className="mt-1"><ConfidenceBadge confidence="policy-check" /></p> : null}
                  {societyId && requestId ? (
                    <p className="mt-1 text-sm"><Link href={requestHref(requestId)} className={link}>Open your request</Link></p>
                  ) : societyId && canTrack && k.processId && state !== "missed" ? (
                    <p className="mt-1 text-sm"><Link href={trackHref(k.processId, trackingDate(k))} className={link}>Track this</Link></p>
                  ) : null}
                </div>
                <p>
                  <span className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1 text-sm font-semibold ${STYLE[state]}`}>
                    <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-current" />
                    {YEAR_STATE_LABEL[state]}
                  </span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {plan.anyTime.length > 0 ? (
        <section aria-labelledby="year-anytime" className="mt-10">
          <h2 id="year-anytime" className="font-serif text-2xl font-medium">Every year, at any time</h2>
          <ul aria-labelledby="year-anytime" className="mt-3 divide-y divide-line border-y border-line">
            {plan.anyTime.map(({ process, why, requestId, done }) => (
              <li key={process.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-4">
                <div className="min-w-0 max-w-prose">
                  <p className="font-medium"><Link href={`/processes/${process.id}`} className={link}>{process.title}</Link></p>
                  <p className="text-sm text-mute">{why}</p>
                </div>
                {societyId ? (
                  <p className="text-sm">
                    {requestId ? (
                      <Link href={requestHref(requestId)} className={link}>{done ? "Done: open your request" : "Open your request"}</Link>
                    ) : canTrack ? (
                      <Link href={trackHref(process.id)} className={link}>Track this</Link>
                    ) : null}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
