import Link from "next/link";
import { ConfidenceBadge, StatusPill } from "@/components/ui/badges";
import { toDraftPlan } from "@/domain/extraction";
import { heuristicExtract } from "@/domain/heuristics";
import { formatGbp } from "@/domain/money";
import { evaluate } from "@/domain/rules/evaluate";
import { formatLongDate, renderPreset } from "@/domain/rules/presets";
import { RULEBOOKS } from "@/domain/rules/registry";
import { EXETER } from "@/domain/rules/rulebooks/exeter";
import { IMPERIAL } from "@/domain/rules/rulebooks/imperial";

// The worked example uses real dates, so it is re-rendered through the day.
export const revalidate = 3600;

const STEPS = [
  {
    title: "Describe the event",
    body: "Type a few sentences or paste the committee group chat. Pick your union so the right rulebook applies.",
  },
  {
    title: "Confirm the facts",
    body: "We show the date, headcount, spend and activity type we found. If something is missing we ask rather than guess.",
  },
  {
    title: "Work the plan",
    body: "Every submission with its last safe day, a risk assessment, a live budget and an FAQ your members can use.",
  },
];

const OUTPUTS = [
  ["Deadlines", "Each form, where it is filed and the last working day to submit, counted around weekends, bank holidays and union closures."],
  ["Risk assessment", "A 5×5 matrix with initial and residual scores, controls and an owner for each hazard. Export to CSV."],
  ["Budget", "Income, costs and break-even. Change a line and the spend thresholds are rechecked straight away."],
  ["Submission drafts", "Text to paste into your union's own form. You stay in control of what is submitted."],
  ["Calendar file", "An .ics file with every deadline and a reminder two days before."],
  ["Member FAQ", "Answers from confirmed details only. Anything else is passed to the committee instead of guessed."],
];

export default function LandingPage() {
  const today = new Date().toISOString().slice(0, 10);
  const imperial = RULEBOOKS[0];
  const preset = imperial.presets[0];
  const text = renderPreset(preset, today);
  const { content } = toDraftPlan(heuristicExtract(text, "describe", today), imperial.id, preset.bodyId, text);
  const example = evaluate(content.facts, { today });

  return (
    <>
      <section className="mx-auto grid max-w-page gap-10 px-4 pb-14 pt-10 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:pb-20 lg:pt-16">
        <div>
          <p className="eyebrow">For Imperial and Exeter society committees</p>
          <h1 className="mt-4 font-serif text-[2.5rem] font-medium leading-[1.05] tracking-tight sm:text-6xl">
            Know every approval deadline before you book anything.
          </h1>
          <p className="mt-5 max-w-prose text-lg leading-relaxed text-mute">
            Describe your event in plain English. Society OS works out which union forms it needs, the last working day
            to submit each one, and drafts the risk assessment and budget to go with them.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link href="/sandbox" className="btn-primary px-5 text-base">
              Try it with your event
            </Link>
            <Link href="#how-it-works" className="btn-secondary px-5 text-base">
              See how it works
            </Link>
          </div>
          <p className="mt-4 text-sm text-mute">No account needed. Do not enter names, student numbers or phone numbers.</p>
        </div>

        <figure className="card self-start p-5 sm:p-6" aria-labelledby="example-caption">
          <figcaption id="example-caption" className="eyebrow">Worked example: {imperial.name}</figcaption>
          <blockquote className="mt-3 border-l-2 border-accent pl-3 font-serif text-[17px] leading-snug text-ink">
            {text}
          </blockquote>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
            <StatusPill status={example.status} />
            <span className="text-sm text-mute">Spend {formatGbp(example.spendGbp)}</span>
          </div>
          <ul className="mt-3 divide-y divide-line">
            {example.requirements.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <div>
                  <p className="font-semibold">{r.title}</p>
                  <p className="text-sm text-mute">{r.system}</p>
                </div>
                <p className="shrink-0 text-sm font-semibold sm:text-right">
                  {r.dueDate ? `Submit by ${formatLongDate(r.dueDate)}` : "No fixed deadline"}
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-3 border-t border-line pt-3 text-sm text-mute">
            <span className="font-semibold text-ink">Pay by:</span> {example.payment.label}
          </p>
        </figure>
      </section>

      <section id="how-it-works" className="border-y border-line bg-card">
        <div className="mx-auto max-w-page px-4 py-14 sm:px-6">
          <p className="eyebrow">How it works</p>
          <h2 className="mt-3 max-w-prose font-serif text-3xl font-medium tracking-tight sm:text-4xl">
            Three steps, about two minutes.
          </h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="rule pt-4">
                <p className="font-serif text-2xl text-mute" aria-hidden>
                  {String(i + 1).padStart(2, "0")}
                </p>
                <h3 className="mt-2 text-lg font-semibold">{step.title}</h3>
                <p className="mt-2 leading-relaxed text-mute">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-page px-4 py-14 sm:px-6">
        <p className="eyebrow">What you get</p>
        <h2 className="mt-3 max-w-prose font-serif text-3xl font-medium tracking-tight sm:text-4xl">
          One plan the whole committee can act on.
        </h2>
        <dl className="mt-8 grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
          {OUTPUTS.map(([title, body]) => (
            <div key={title} className="border-t border-line pt-4">
              <dt className="text-lg font-semibold">{title}</dt>
              <dd className="mt-1.5 leading-relaxed text-mute">{body}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="rules" className="border-y border-line bg-card">
        <div className="mx-auto max-w-page px-4 py-14 sm:px-6">
          <p className="eyebrow">Rules covered</p>
          <h2 className="mt-3 max-w-prose font-serif text-3xl font-medium tracking-tight sm:text-4xl">
            Thresholds are written in code, not guessed by AI.
          </h2>
          <p className="mt-4 max-w-prose leading-relaxed text-mute">
            AI reads your description. It never decides a threshold, a lead time or a date. Those come from a versioned
            rulebook for each union, and every rule is labelled either as verified against a union source or as one to
            confirm with your union.
          </p>
          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <article className="card bg-paper p-5">
              <h3 className="font-serif text-2xl font-medium">Imperial College Union</h3>
              <ul className="mt-4 space-y-3 text-[15px] leading-relaxed">
                <li>
                  Activity proposal <strong>3 weeks to 2 months</strong> ahead, by the Union&rsquo;s published timeframe:
                  6 weeks for an external speaker, 1 month for a UK trip, 2 months for international travel or{" "}
                  {IMPERIAL.largeEventHeadcount}+ attendees.
                </li>
                <li>
                  Event Budget when spend is <strong>{formatGbp(IMPERIAL.eventBudgetThresholdGbp)} or more</strong>.
                </li>
                <li>
                  Purchase Order or Union credit card for <strong>{formatGbp(IMPERIAL.purchaseOrderThresholdGbp)} or more</strong>,
                  or any supplier invoice.
                </li>
                <li>Filed in eActivities. Tickets and merchandise through the Union shop.</li>
              </ul>
            </article>
            <article className="card bg-paper p-5">
              <h3 className="font-serif text-2xl font-medium">Exeter Students&rsquo; Guild</h3>
              <ul className="mt-4 space-y-3 text-[15px] leading-relaxed">
                <li>
                  Individual Event Risk Assessment <strong>{EXETER.overnightLeadDays} working days</strong> ahead for
                  overnight or international trips, <strong>{EXETER.speakerOrPerformanceLeadDays}</strong> for external
                  speakers or large performances, <strong>{EXETER.largeOrAdventureLeadDays}</strong> for more than{" "}
                  {EXETER.largeEventHeadcount} attendees or adventure activities.
                </li>
                <li>
                  Event Budget when spend is <strong>more than {formatGbp(EXETER.eventBudgetThresholdGbp)}</strong>.
                </li>
                <li>FIXR tickets go on sale only after Activities Team approval.</li>
                <li className="flex flex-wrap items-center gap-2">
                  Athletic Union clubs: Guild rules shown as a guide. <ConfidenceBadge confidence="policy-check" />
                </li>
              </ul>
            </article>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-page gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2">
        <div>
          <p className="eyebrow">Fits what you already use</p>
          <h2 className="mt-3 font-serif text-3xl font-medium tracking-tight sm:text-4xl">
            Your union&rsquo;s systems stay the record.
          </h2>
          <p className="mt-4 max-w-prose leading-relaxed text-mute">
            Society OS sits before eActivities, the Guild website and FIXR. It prepares what you need and tells you
            where to file it. It never submits on your behalf, and WhatsApp stays where your members ask questions.
          </p>
        </div>
        <div>
          <p className="eyebrow">Privacy by default</p>
          <h2 className="mt-3 font-serif text-3xl font-medium tracking-tight sm:text-4xl">
            Plans carry facts about events, not people.
          </h2>
          <p className="mt-4 max-w-prose leading-relaxed text-mute">
            Sandbox plans are public links, so keep names, student numbers and emergency contacts out of them. Speaker
            names in pasted chats are stripped before anything is saved. Read the{" "}
            <Link href="/privacy" className="text-accent underline underline-offset-4">privacy notice</Link>.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-page px-4 sm:px-6">
        <div className="rounded-[4px] bg-accent px-6 py-10 text-white sm:px-10">
          <h2 className="max-w-prose font-serif text-3xl font-medium tracking-tight sm:text-4xl">
            Find out what your next event needs.
          </h2>
          <p className="mt-3 max-w-prose text-white/85">Start from one of the example events or describe your own.</p>
          <Link href="/sandbox" className="btn mt-6 bg-card px-5 text-base text-accent hover:bg-paper">
            Open the sandbox
          </Link>
        </div>
      </section>
    </>
  );
}
