import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { RulePreview, type RuleExample } from "@/components/site/RulePreview";
import { toDraftPlan } from "@/domain/extraction";
import { heuristicExtract } from "@/domain/heuristics";
import { formatGbp } from "@/domain/money";
import { STATUS_LABEL, evaluate } from "@/domain/rules/evaluate";
import { formatLongDate, renderPreset } from "@/domain/rules/presets";
import { RULEBOOKS } from "@/domain/rules/registry";
import { processesByArea } from "@/domain/processes/registry";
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

const FAQS = [
  ["Does SocOS submit forms to my union?", "No. It prepares the text, dates and files, and tells you where each one goes. A committee member submits in eActivities, the Guild website or FIXR."],
  ["Do I need an account?", "Not to try it. The sandbox builds a full plan without signing in. An account lets a committee save events, invite members and get reminders."],
  ["Where do the deadlines come from?", "From a versioned rulebook for each union, written in code and linked to the union page it came from. AI only reads your description; it never sets a threshold or a date."],
  ["What if a rule is not confirmed?", "It is labelled \u201cConfirm with your union\u201d instead of \u201cVerified rule\u201d, so you know to check before relying on it."],
  ["What should I keep out of a sandbox plan?", "Names, student numbers, phone numbers and emergency contacts. Sandbox plans are public links."],
] as const;

const TOOLS = [
  ["/processes", "Union processes", "Where each one goes, how far ahead, and what gets it sent back."],
  ["/money", "Money helper", "Claim, purchase order or credit card? When it will be paid, and what an invoice comes to with VAT."],
  ["/year", "Committee year", "The year’s fixed dates in order, from handover to budgeting."],
  ["/email", "Email reader", "Paste a reply from the Union and see what it is asking for and what to do next."],
  ["/merch", "Merch Studio", "Design society kit, open a group buy with a deadline, and hand the supplier a tech pack."],
] as const;

export default function LandingPage() {
  const today = new Date().toISOString().slice(0, 10);
  const processCount = processesByArea("imperial").reduce((n, g) => n + g.processes.length, 0);
  const rules: Record<string, string[]> = {
    imperial: [
      `Activity proposal 3 weeks to 2 months ahead: 6 weeks for an external speaker, 1 month for a UK trip, 2 months for international travel or ${IMPERIAL.largeEventHeadcount}+ attendees.`,
      `Event Budget when spend is ${formatGbp(IMPERIAL.eventBudgetThresholdGbp)} or more.`,
      `Purchase Order or Union credit card for ${formatGbp(IMPERIAL.purchaseOrderThresholdGbp)} or more, or any supplier invoice.`,
      "Filed in eActivities. Tickets and merchandise through the Union shop.",
    ],
    exeter: [
      `Individual Event Risk Assessment ${EXETER.overnightLeadDays} working days ahead for overnight or international trips, ${EXETER.speakerOrPerformanceLeadDays} for external speakers or large performances, ${EXETER.largeOrAdventureLeadDays} for more than ${EXETER.largeEventHeadcount} attendees or adventure activities.`,
      `Event Budget when spend is more than ${formatGbp(EXETER.eventBudgetThresholdGbp)}.`,
      "FIXR tickets go on sale only after Activities Team approval.",
      "Athletic Union clubs: Guild rules shown as a guide. Confirm with your union.",
    ],
  };
  const examples: RuleExample[] = RULEBOOKS.map((book) => {
    // A society event that is not a sports club, so each union's first body applies.
    const text = renderPreset(
      {
        id: "landing-ball",
        label: "Society ball",
        trigger: "high",
        bodyId: book.bodies[0].id,
        daysAhead: 75,
        text: "Law Society ball on {date} at a city-centre hotel for 180 guests, with an external after-dinner speaker. Tickets £45. Venue and catering £6,300 under a venue contract, DJ £350, decorations £200.",
      },
      today,
    );
    const { content } = toDraftPlan(heuristicExtract(text, "describe", today), book.id, book.bodies[0].id, text);
    const result = evaluate(content.facts, { today });
    return {
      id: book.id,
      name: book.name,
      shortName: book.shortName,
      text,
      status: STATUS_LABEL[result.status],
      spend: formatGbp(result.spendGbp),
      payment: result.payment.label,
      deadlines: result.requirements.map((r) => ({
        id: r.id,
        title: r.title,
        system: r.system,
        due: r.dueDate ? `Submit by ${formatLongDate(r.dueDate)}` : "No fixed deadline",
        note:
          r.confidence === "policy-check"
            ? "Confirm with your union"
            : r.dueDate && r.leadConfidence === "policy-check"
              ? "Date is a recommended buffer, not a published rule"
              : null,
      })),
      rules: rules[book.id] ?? [],
    };
  });

  return (
    <div className="bg-card">
      <section className="fx-hero"><div className="page pb-14 pt-12 sm:pb-20 sm:pt-20">
        <h1 className="max-w-3xl text-[2.25rem] font-semibold leading-[1.1] sm:text-[3.25rem]">
          Know every approval deadline before you book anything.
        </h1>
        <p className="mt-5 max-w-prose text-lg leading-relaxed text-mute">
          Describe your event in plain English. SocOS works out which union forms it needs, the last working day to
          submit each one, and drafts the risk assessment and budget to go with them.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
          <Link href="/sandbox" className="btn-primary px-6">
            Try it with your event
            <ArrowRight aria-hidden size={18} strokeWidth={1.75} />
          </Link>
          <Link href="/processes" className="btn-secondary px-6">Browse union processes</Link>
        </div>
        <p className="mt-4 text-sm text-faint">
          For Imperial and Exeter society committees. No account needed. Do not enter names, student numbers or phone numbers.
        </p>
      </div></section>

      <section id="rules" className="fx-reveal page pb-16 sm:pb-24" aria-labelledby="rules-h">
        <h2 id="rules-h" className="page-title">The same event, two rulebooks.</h2>
        <p className="lede">
          AI reads your description. It never decides a threshold, a lead time or a date. Those come from a versioned
          rulebook for each union, and every rule is labelled as verified against a union source or as one to confirm.
        </p>
        <div className="mt-8"><RulePreview examples={examples} /></div>
      </section>

      <section id="how-it-works" className="fx-band border-y border-line bg-paper py-16 sm:py-24" aria-labelledby="how-h">
        <div className="page">
          <h2 id="how-h" className="page-title">How it works</h2>
          <div className="mt-8 grid gap-4 lg:grid-cols-3">
            <ol className="fx-card rounded-sheet border border-line bg-card p-6 lg:row-span-2">
              {STEPS.map((step, i) => (
                <li key={step.title} className="border-b border-line py-5 first:pt-0 last:border-0 last:pb-0">
                  <p className="eyebrow">Step <span className="num">{i + 1}</span></p>
                  <h3 className="mt-1 text-lg font-semibold">{step.title}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-mute">{step.body}</p>
                </li>
              ))}
            </ol>
            <div className="fx-card rounded-sheet border border-line bg-card p-6 lg:col-span-2">
              <h3 className="text-lg font-semibold">One plan the whole committee can act on</h3>
              <dl className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2">
                {OUTPUTS.map(([title, text]) => (
                  <div key={title}>
                    <dt className="text-[15px] font-semibold">{title}</dt>
                    <dd className="mt-1 text-[15px] leading-relaxed text-mute">{text}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="fx-card rounded-sheet border border-line bg-card p-6">
              <h3 className="text-lg font-semibold">Your union&rsquo;s systems stay the record</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-mute">
                SocOS sits before eActivities, the Guild website and FIXR. It prepares what you need and tells you
                where to file it. It never submits on your behalf.
              </p>
            </div>
            <div className="fx-card rounded-sheet border border-line bg-card p-6">
              <h3 className="text-lg font-semibold">Plans carry facts about events, not people</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-mute">
                Sandbox plans are public links, so keep names, student numbers and emergency contacts out of them. Read the{" "}
                <Link href="/privacy" className="link">privacy notice</Link>.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="fx-reveal page grid gap-x-16 gap-y-8 py-16 sm:py-24 lg:grid-cols-[1fr_1.5fr]" aria-labelledby="tools-h">
        <div>
          <h2 id="tools-h" className="page-title">The rest of the committee year.</h2>
          <p className="lede">
            Events are one job. SocOS also covers the paperwork around them, each as a small tool you can open without
            an account. The union tools cover Imperial College Union for now, with <span className="num">{processCount}</span> processes documented.
          </p>
        </div>
        <ul className="border-t border-line">
          {TOOLS.map(([href, title, text]) => (
            <li key={href} className="border-b border-line">
              <Link href={href} className="group flex items-center justify-between gap-6 py-4">
                <span>
                  <span className="block font-semibold group-hover:underline group-hover:underline-offset-4">{title}</span>
                  <span className="mt-0.5 block text-[15px] leading-relaxed text-mute">{text}</span>
                </span>
                <ArrowRight aria-hidden size={18} strokeWidth={1.75} className="shrink-0 text-faint group-hover:text-ink" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="fx-reveal page grid gap-x-16 gap-y-6 pb-16 sm:pb-24 lg:grid-cols-[1fr_1.5fr]" aria-labelledby="faq-h">
        <h2 id="faq-h" className="page-title">Questions committees ask first.</h2>
        <div className="border-t border-line">
          {FAQS.map(([q, a]) => (
            <details key={q} className="group border-b border-line">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-semibold">
                {q}
                <Plus aria-hidden size={18} strokeWidth={1.75} className="shrink-0 text-faint transition-transform group-open:rotate-45" />
              </summary>
              <p className="max-w-prose pb-5 leading-relaxed text-mute">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="fx-band border-t border-line bg-paper py-14 sm:py-20">
        <div className="page flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="page-title">Find out what your next event needs.</h2>
            <p className="mt-2 text-mute">Start from one of the example events or describe your own.</p>
          </div>
          <Link href="/sandbox" className="btn-primary shrink-0 px-6">Open the sandbox</Link>
        </div>
      </section>
    </div>
  );
}
