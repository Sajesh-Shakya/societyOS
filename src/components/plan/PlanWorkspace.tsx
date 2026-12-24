"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { EventRequestsList } from "@/components/processes/EventRequests";
import { ConfidenceBadge, SourceLink, StatusPill } from "@/components/ui/badges";
import { buildAnnouncement } from "@/domain/announcement";
import { summariseBudget } from "@/domain/budget";
import type { PlanContent } from "@/domain/event";
import { generateFaqs } from "@/domain/faq";
import { formatGbp } from "@/domain/money";
import { evaluatePlan, isOutstanding } from "@/domain/plan-eval";
import { suggestRequests } from "@/domain/processes/event-requests";
import { formatLongDate } from "@/domain/rules/presets";
import { getRulebook } from "@/domain/rules/registry";
import { applyFacts } from "@/domain/plan-edit";
import { BudgetSection } from "./BudgetSection";
import { DeadlinesSection } from "./DeadlinesSection";
import { ExportsSection } from "./ExportsSection";
import { FactsForm } from "./FactsForm";
import { MemberFaq } from "./MemberFaq";
import { RiskSection } from "./RiskSection";
import { ShareSection } from "./ShareSection";
import { usePlanState, type RemoteStore } from "./usePlanState";

const SECTIONS = [
  ["deadlines", "Deadlines"],
  ["risk", "Risk assessment"],
  ["budget", "Budget"],
  ["share", "Announcement and FAQ"],
  ["exports", "Exports"],
] as const;

interface Props {
  planId: string;
  initial: PlanContent;
  today: string;
  origin: string;
  /** Set for a saved society event: edits go to the database and there is no public page. */
  remote?: RemoteStore;
  /** Where "back" leads when the plan cannot be shown. */
  homePath?: string;
}

export function PlanWorkspace({ planId, initial, today, origin, remote, homePath = "/sandbox" }: Props) {
  const { content, checklist, setContent, setChecklist, hasLocalEdits, reset, saveState, saveError } = usePlanState(planId, initial, remote);
  const [editing, setEditing] = useState(false);
  const { facts } = content;

  const budget = useMemo(() => summariseBudget(content.budgetItems, facts.headcount), [content.budgetItems, facts.headcount]);
  const evaluation = useMemo(() => evaluatePlan(content, checklist, today), [content, checklist, today]);

  const requests = useMemo(() => (evaluation ? suggestRequests(facts, evaluation) : { needed: [], optional: [] }), [facts, evaluation]);

  const rulebook = getRulebook(facts.universityId);
  const body = rulebook?.bodies.find((b) => b.id === facts.bodyId);
  const faqPath = `/plan/${planId}/faq`;
  const faqUrl = remote ? null : `${origin}${faqPath}`;

  /** FAQs and the announcement are derived from the facts, so they follow every edit. */
  const update = (next: PlanContent) => setContent({ ...next, faqItems: generateFaqs(next) });

  if (!evaluation || !rulebook) {
    return (
      <div className="mx-auto max-w-page px-4 py-12 sm:px-6">
        <h1 className="font-serif text-3xl font-medium">This plan could not be checked</h1>
        <p className="mt-3 max-w-prose text-mute">Its details are incomplete. Start again to rebuild it.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          {hasLocalEdits ? <button type="button" className="btn-secondary" onClick={reset}>Discard my edits</button> : null}
          <Link href={homePath} className="btn-primary">{remote ? "Back to events" : "Open the sandbox"}</Link>
        </div>
      </div>
    );
  }

  const outstanding = evaluation.requirements.filter((r) => isOutstanding(checklist, r.id)).length;
  const thresholdNote = `Thresholds are tested against ${formatGbp(evaluation.spendGbp)} of spend. ${evaluation.payment.label}: ${evaluation.payment.rationale}`;

  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6 sm:py-12">
      <header>
        <p className="eyebrow">
          {rulebook.name}
          {body && rulebook.bodies.length > 1 ? ` · ${body.name}` : ""} · rulebook {evaluation.rulebookVersion}
        </p>
        <h1 className="mt-3 break-words font-serif text-3xl font-medium tracking-tight sm:text-4xl">{facts.title}</h1>
        <p className="mt-2 text-mute">
          {facts.eventDate ? formatLongDate(facts.eventDate) : "Date to be confirmed"}
          {facts.location ? ` · ${facts.location}` : ""} · {facts.headcount} attending · {formatGbp(evaluation.spendGbp)} spend
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2" aria-live="polite">
          <StatusPill status={evaluation.status} />
          <p className="text-sm text-mute">
            {evaluation.requirements.length === 0
              ? "Nothing to submit."
              : outstanding === 0
                ? "Everything is submitted."
                : `${outstanding} of ${evaluation.requirements.length} submissions outstanding` +
                  (evaluation.nextDueDate ? `, next due ${formatLongDate(evaluation.nextDueDate)}.` : ".")}
          </p>
        </div>
        <div className="no-print mt-5 flex flex-wrap gap-3">
          <button type="button" className="btn-secondary" aria-expanded={editing} aria-controls="plan-facts" onClick={() => setEditing((e) => !e)}>
            {editing ? "Done editing" : "Edit event details"}
          </button>
          {hasLocalEdits ? (
            <button type="button" className="btn-quiet" onClick={reset}>Discard my edits</button>
          ) : null}
        </div>
        {remote ? (
          <p className="no-print mt-3 text-sm text-mute" role="status">
            {!remote.save
              ? "You have view access. Changes you make here are not saved."
              : saveState === "error"
                ? saveError
                : saveState === "saving" || saveState === "pending"
                  ? "Saving…"
                  : saveState === "saved"
                    ? "All changes saved."
                    : "Changes save automatically for the whole committee."}
          </p>
        ) : null}
        {hasLocalEdits ? (
          <p className="no-print mt-3 text-sm text-mute">
            Your edits and checklist are saved in this browser only. The shared link shows the original plan.
          </p>
        ) : null}
      </header>

      {editing ? (
        <section id="plan-facts" aria-label="Event details" className="card no-print mt-6 p-4 sm:p-6">
          <FactsForm facts={facts} idPrefix="plan-facts" onChange={(next) => setContent(applyFacts(content, next))} />
        </section>
      ) : null}

      {evaluation.notices.length > 0 ? (
        <ul className="mt-6 space-y-3" aria-label="Things to know">
          {evaluation.notices.map((n) => (
            <li
              key={n.id}
              className={`rounded-[4px] border p-4 ${n.tone === "warning" ? "border-warn/40 bg-warn-soft" : "border-line bg-wash"}`}
            >
              <p className="font-semibold">{n.title}</p>
              <p className="mt-1 leading-relaxed">{n.body}</p>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                <ConfidenceBadge confidence={n.confidence} />
                <SourceLink source={n.source} />
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <nav aria-label="Plan sections" className="no-print sticky top-0 z-10 -mx-4 mt-8 overflow-x-auto border-y border-line bg-paper px-4 sm:-mx-6 sm:px-6">
        <ul className="flex gap-1 whitespace-nowrap">
          {SECTIONS.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="inline-flex min-h-11 items-center rounded-[3px] px-2.5 text-sm font-medium text-ink hover:underline">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <section id="deadlines" aria-labelledby="deadlines-h" className="scroll-mt-16 pt-10">
        <h2 id="deadlines-h" className="font-serif text-2xl font-medium">Deadlines and submissions</h2>
        <div className="mt-4">
          <DeadlinesSection content={content} evaluation={evaluation} checklist={checklist} onChecklist={setChecklist} today={today} />
        </div>
        {remote || requests.needed.length + requests.optional.length === 0 ? null : (
          <div className="no-print mt-8">
            <h3 className="font-serif text-xl font-medium">Union requests for this event</h3>
            <div className="mt-3"><EventRequestsList plan={requests} /></div>
          </div>
        )}
      </section>

      <section id="risk" aria-labelledby="risk-h" className="scroll-mt-16 pt-12">
        <h2 id="risk-h" className="font-serif text-2xl font-medium">Risk assessment</h2>
        <div className="mt-4">
          <RiskSection items={content.riskItems} onChange={(riskItems) => update({ ...content, riskItems })} />
        </div>
      </section>

      <section id="budget" aria-labelledby="budget-h" className="scroll-mt-16 pt-12">
        <h2 id="budget-h" className="font-serif text-2xl font-medium">Budget</h2>
        <div className="mt-4">
          <BudgetSection
            items={content.budgetItems}
            headcount={facts.headcount}
            summary={budget}
            thresholdNote={thresholdNote}
            onChange={(budgetItems) => update({ ...content, budgetItems })}
          />
          {evaluation.payment.warnings.length > 0 ? (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-mute">
              {evaluation.payment.warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          ) : null}
          <div className="mt-2"><SourceLink source={evaluation.payment.source} /></div>
        </div>
      </section>

      <section id="share" aria-labelledby="share-h" className="scroll-mt-16 pt-12">
        <h2 id="share-h" className="font-serif text-2xl font-medium">Announcement and member FAQ</h2>
        <div className="mt-4">
          <ShareSection
            announcement={buildAnnouncement(content, faqUrl ?? undefined)}
            faqItems={content.faqItems}
            faqPath={faqPath}
            faqUrl={faqUrl}
            hasLocalEdits={hasLocalEdits}
          />
        </div>
        {remote ? null : (
        <div className="no-print mt-8 max-w-prose">
          <h3 className="font-serif text-xl font-medium">Try a member question</h3>
          <p className="mt-1 text-sm text-mute">
            Answers come only from the plan as it was shared. Anything it does not cover is passed to the committee.
          </p>
          <div className="mt-3"><MemberFaq planId={planId} /></div>
        </div>
        )}
      </section>

      <section id="exports" aria-labelledby="exports-h" className="no-print scroll-mt-16 pt-12">
        <h2 id="exports-h" className="font-serif text-2xl font-medium">Exports</h2>
        <div className="mt-4">
          <ExportsSection planId={planId} content={content} evaluation={evaluation} checklist={checklist} />
        </div>
      </section>

      <p className="mt-12 max-w-prose border-t border-line pt-5 text-sm text-mute">
        Society OS prepares your submissions; it does not file them. Your union decides, and its own systems remain the
        record. Rules labelled &ldquo;Confirm with your union&rdquo; are our best reading, not published policy.
      </p>
    </div>
  );
}
