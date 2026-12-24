import Link from "next/link";
import { DeadlineRunway } from "@/components/ui/DeadlineRunway";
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
    <div className="page pb-4 pt-2">
      <section className="bento lg:grid-cols-12">
        <div className="tile flex flex-col justify-between lg:col-span-7 lg:p-10">
          <div>
            <h1 className="font-display text-[2.5rem] font-semibold leading-[1.02] tracking-tight sm:text-6xl">
              Know every approval deadline before you book anything.
            </h1>
            <p className="mt-5 max-w-prose text-lg leading-relaxed text-mute">
              Describe your event in plain English. Society OS works out which union forms it needs, the last working day
              to submit each one, and drafts the risk assessment and budget to go with them.
            </p>
          </div>
          <div className="mt-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link href="/sandbox" className="btn-primary px-6 text-base">
                Try it with your event
              </Link>
              <Link href="/processes" className="btn-secondary px-6 text-base">
                Browse union processes
              </Link>
            </div>
            <p className="mt-4 text-sm text-mute">
              For Imperial and Exeter society committees. No account needed. Do not enter names, student numbers or phone numbers.
            </p>
          </div>
        </div>

        <figure className="tile-ink lg:col-span-5 lg:row-span-2" aria-labelledby="example-caption">
          <figcaption id="example-caption" className="text-[13px] font-semibold text-white/70">Worked example: {imperial.name}</figcaption>
          <blockquote className="mt-3 text-[17px] leading-snug text-white">{text}</blockquote>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <StatusPill status={example.status} />
            <span className="text-sm text-white/70">Spend {formatGbp(example.spendGbp)}</span>
          </div>
          <div className="mt-5">
            <DeadlineRunway today={today} eventDate={content.facts.eventDate} marks={example.requirements} onDark />
          </div>
          <ul className="mt-4 divide-y divide-white/15">
            {example.requirements.map((r) => (
              <li key={r.id} className="py-3">
                <p className="font-display text-lg font-semibold leading-tight">
                  {r.dueDate ? `Submit by ${formatLongDate(r.dueDate)}` : "No fixed deadline"}
                </p>
                <p className="mt-0.5 text-sm text-white/70">
                  {r.title} · {r.system}
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-3 border-t border-white/15 pt-3 text-sm text-white/70">
            <span className="font-semibold text-white">Pay by:</span> {example.payment.label}
          </p>
        </figure>

        <ol id="how-it-works" className="bento scroll-mt-4 sm:grid-cols-3 lg:col-span-7">
          {STEPS.map((step, i) => (
            <li key={step.title} className={["tile-lilac", "tile-sky", "tile-lime"][i]}>
              <p className="figure" aria-hidden>{i + 1}</p>
              <h2 className="mt-3 text-lg font-semibold">{step.title}</h2>
              <p className="mt-1.5 text-[15px] leading-relaxed">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-3 sm:mt-4" aria-labelledby="outputs-h">
        <div className="bento sm:grid-cols-2 lg:grid-cols-4">
          <div className="tile lg:col-span-2">
            <h2 id="outputs-h" className="page-title">One plan the whole committee can act on.</h2>
          </div>
          {OUTPUTS.map(([title, body]) => (
            <div key={title} className="tile">
              <h3 className="tile-title">{title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-mute">{body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="rules" className="bento mt-3 scroll-mt-4 sm:mt-4 lg:grid-cols-3" aria-labelledby="rules-h">
        <div className="tile-lilac">
          <h2 id="rules-h" className="font-display text-3xl font-semibold leading-tight tracking-tight">
            Thresholds are written in code, not guessed by AI.
          </h2>
          <p className="mt-4 leading-relaxed">
            AI reads your description. It never decides a threshold, a lead time or a date. Those come from a versioned
            rulebook for each union, and every rule is labelled either as verified against a union source or as one to
            confirm with your union.
          </p>
        </div>
        <article className="tile">
          <h3 className="tile-title text-2xl">Imperial College Union</h3>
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
        <article className="tile">
          <h3 className="tile-title text-2xl">Exeter Students&rsquo; Guild</h3>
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
      </section>

      <section className="bento mt-3 sm:mt-4 lg:grid-cols-3">
        <div className="tile-sky">
          <h2 className="tile-title text-2xl">Your union&rsquo;s systems stay the record.</h2>
          <p className="mt-3 leading-relaxed">
            Society OS sits before eActivities, the Guild website and FIXR. It prepares what you need and tells you
            where to file it. It never submits on your behalf, and WhatsApp stays where your members ask questions.
          </p>
        </div>
        <div className="tile">
          <h2 className="tile-title text-2xl">Plans carry facts about events, not people.</h2>
          <p className="mt-3 leading-relaxed text-mute">
            Sandbox plans are public links, so keep names, student numbers and emergency contacts out of them. Speaker
            names in pasted chats are stripped before anything is saved. Read the{" "}
            <Link href="/privacy" className="text-accent underline underline-offset-4">privacy notice</Link>.
          </p>
        </div>
        <div className="tile flex flex-col bg-accent text-white">
          <h2 className="tile-title text-2xl">Find out what your next event needs.</h2>
          <p className="mt-3 text-white/85">Start from one of the example events or describe your own.</p>
          <Link href="/sandbox" className="btn mt-auto self-start bg-card px-6 text-base text-accent hover:bg-paper">
            Open the sandbox
          </Link>
        </div>
      </section>
    </div>
  );
}
