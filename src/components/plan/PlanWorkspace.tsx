"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, Pencil } from "lucide-react";
import Link from "next/link";
import { EventRequestsList } from "@/components/processes/EventRequests";
import { Disclosure } from "@/components/ui/Disclosure";
import { DeadlineRunway } from "@/components/ui/DeadlineRunway";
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

// Submissions done out of the total. Decorative: the same count is in the text beside it.
function ProgressRing({ done, total }: { done: number; total: number }) {
  const r = 15;
  const c = 2 * Math.PI * r;
  return (
    <span aria-hidden className="fx-ring relative inline-flex h-10 w-10 shrink-0 items-center justify-center">
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
        <circle cx="18" cy="18" r={r} fill="none" strokeWidth="3" className="stroke-line" />
        <circle
          cx="18" cy="18" r={r} fill="none" strokeWidth="3" strokeLinecap="round"
          className={done === total ? "stroke-go" : "stroke-accent"}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - done / total)}
          style={{ transition: "stroke-dashoffset 600ms cubic-bezier(0.16, 1, 0.3, 1)" }}
        />
      </svg>
      <span className="num text-[11px] font-medium">{done}/{total}</span>
    </span>
  );
}

export function PlanWorkspace({ planId, initial, today, origin, remote, homePath = "/sandbox" }: Props) {
  const { content, checklist, setContent, setChecklist, hasLocalEdits, reset, saveState, saveError } = usePlanState(planId, initial, remote);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<(typeof SECTIONS)[number][0]>("deadlines");
  /** A link to a section (#budget) opens that tab. */
  useEffect(() => {
    const fromHash = () => {
      const id = window.location.hash.slice(1);
      if (!SECTIONS.some(([s]) => s === id)) return;
      setTab(id as (typeof SECTIONS)[number][0]);
      // The panel was hidden when the browser tried to scroll to it.
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  /** Keep the selected tab visible in the scrolling tab strip on narrow screens. */
  useEffect(() => {
    const el = document.getElementById(`tab-${tab}`);
    const strip = el?.parentElement;
    if (el && strip) strip.scrollLeft = el.offsetLeft - (strip.clientWidth - el.offsetWidth) / 2;
  }, [tab]);
  /** Inactive panels stay mounted so edits survive, and all of them print. */
  // Where the selected tab sits, so the underline can slide to it (used only by the motion experiment).
  useEffect(() => {
    const place = () => {
      const el = document.getElementById(`tab-${tab}`);
      const list = el?.parentElement;
      if (!el || !list) return;
      list.style.setProperty("--tab-x", `${el.offsetLeft}px`);
      list.style.setProperty("--tab-w", `${el.offsetWidth}px`);
    };
    place();
    // A narrower window can leave the selected tab scrolled out of the bar.
    const resized = () => {
      place();
      const el = document.getElementById(`tab-${tab}`);
      const list = el?.parentElement;
      if (!el || !list) return;
      if (el.offsetLeft + el.offsetWidth > list.scrollLeft + list.clientWidth) {
        list.scrollLeft = el.offsetLeft + el.offsetWidth - list.clientWidth + 16;
      } else if (el.offsetLeft < list.scrollLeft) list.scrollLeft = Math.max(0, el.offsetLeft - 16);
    };
    window.addEventListener("resize", resized);
    return () => window.removeEventListener("resize", resized);
  }, [tab]);

  const panel = (id: string) => (tab === id ? "reveal" : "hidden print:block");
  const onTabKey = (e: React.KeyboardEvent) => {
    const i = SECTIONS.findIndex(([id]) => id === tab);
    const next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 + SECTIONS.length : e.key === "Home" ? 0 : e.key === "End" ? SECTIONS.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    const id = SECTIONS[next % SECTIONS.length][0];
    setTab(id);
    document.getElementById(`tab-${id}`)?.focus();
  };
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
        <h1 className="page-title">This plan could not be checked</h1>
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

  const saveNote = remote
    ? !remote.save
      ? "You have view access. Changes you make here are not saved."
      : saveState === "error"
        ? saveError
        : saveState === "saving" || saveState === "pending"
          ? "Saving…"
          : saveState === "saved"
            ? "All changes saved."
            : "Changes save automatically for the whole committee."
    : null;

  return (
    <div data-union={rulebook.id} className="page py-8 sm:py-10">
      <header>
        <p className="eyebrow">
          {rulebook.name}
          {body && rulebook.bodies.length > 1 ? ` · ${body.name}` : ""} · rulebook {evaluation.rulebookVersion}
        </p>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="page-title break-words">{facts.title}</h1>
            <p className="mt-1.5 text-mute">
              <span className="num">{facts.eventDate ? formatLongDate(facts.eventDate) : "Date to be confirmed"}</span>
              {facts.location ? ` · ${facts.location}` : ""} · <span className="num">{facts.headcount}</span> attending
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2">
            {hasLocalEdits ? <button type="button" className="btn-quiet" onClick={reset}>Discard my edits</button> : null}
            <button type="button" className="btn-secondary" aria-expanded={editing} aria-controls="plan-facts" onClick={() => setEditing((e) => !e)}>
              <Pencil aria-hidden size={16} strokeWidth={1.75} />
              {editing ? "Done editing" : "Edit event details"}
            </button>
          </div>
        </div>
        {saveNote ? <p className="no-print mt-2 text-sm text-mute" role="status">{saveNote}</p> : null}
        {hasLocalEdits ? (
          <p className="no-print mt-2 text-sm text-mute">
            Your edits and checklist are saved in this browser only. The shared link shows the original plan.
          </p>
        ) : null}

        <div className="fx-summary mt-6 grid gap-x-8 gap-y-5 rounded-sheet border border-line bg-card p-5 lg:grid-cols-[1fr_auto] lg:items-center">
        <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-[auto_1fr_1fr] lg:items-center" aria-live="polite">
          <div>
            <dt className="eyebrow">Status</dt>
            <dd className="mt-1.5 flex items-center gap-3">
              <StatusPill status={evaluation.status} />
              {evaluation.requirements.length > 0 ? (
                <ProgressRing done={evaluation.requirements.length - outstanding} total={evaluation.requirements.length} />
              ) : null}
            </dd>
          </div>
          <div>
            <dt className="eyebrow">Next blocking deadline</dt>
            <dd className="figure mt-1">
              {evaluation.nextDueDate && outstanding > 0 ? formatLongDate(evaluation.nextDueDate) : outstanding === 0 ? "All clear" : "No fixed date"}
            </dd>
            <dd className="mt-0.5 text-sm text-mute">
              {evaluation.requirements.length === 0
                ? "Nothing to submit."
                : outstanding === 0
                  ? "Everything is submitted."
                  : `${outstanding} of ${evaluation.requirements.length} submissions outstanding`}
            </dd>
          </div>
          <div>
            <dt className="eyebrow">Spend tested against the rules</dt>
            <dd className="figure mt-1">{formatGbp(evaluation.spendGbp)}</dd>
            <dd className="mt-0.5 text-sm text-mute">Pay by: {evaluation.payment.label}</dd>
          </div>
        </dl>
          <div className="no-print">
            <button type="button" className="btn-primary w-full lg:w-auto" onClick={() => setTab("exports")}>
              <Download aria-hidden size={18} strokeWidth={1.75} />
              Export
            </button>
          </div>
        </div>
      </header>

      {editing ? (
        <section id="plan-facts" aria-label="Event details" className="sheet no-print mt-4">
          <FactsForm facts={facts} idPrefix="plan-facts" onChange={(next) => setContent(applyFacts(content, next))} />
        </section>
      ) : null}

      {evaluation.notices.length > 0 ? (
        <ul className="mt-4 space-y-2" aria-label="Things to know">
          {evaluation.notices.map((n) => (
            <li key={n.id} className={`${n.tone === "warning" ? "state-warn" : "note"} px-4 py-0.5`}>
              <Disclosure as="p" title={<span className="text-ink">{n.title}</span>}>
                <p className="max-w-prose leading-relaxed text-ink">{n.body}</p>
                <div className="mb-3 mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <ConfidenceBadge confidence={n.confidence} />
                  <SourceLink source={n.source} />
                </div>
              </Disclosure>
            </li>
          ))}
        </ul>
      ) : null}

      <div
        role="tablist"
        aria-label="Plan sections"
        onKeyDown={onTabKey}
        className="tabs tabs-slide no-print sticky top-0 z-10 -mx-4 mt-8 bg-paper/80 px-4 backdrop-blur-md sm:-mx-6 sm:px-6"
      >
        {SECTIONS.map(([id, label]) => (
          <button
            key={id}
            id={`tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={id}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)}
            className="tab"
          >
            {label}
          </button>
        ))}
      </div>

      <section id="deadlines" role="tabpanel" aria-labelledby="deadlines-h" className={`pt-6 ${panel("deadlines")}`}>
        <h2 id="deadlines-h" className="text-xl font-semibold">Deadlines and submissions</h2>
        <div className="mt-4 max-w-task">
          <DeadlineRunway
            today={today}
            eventDate={facts.eventDate}
            marks={evaluation.requirements.map((r) => ({ id: r.id, title: r.title, dueDate: r.dueDate, done: !isOutstanding(checklist, r.id) }))}
          />
        </div>
        <div className="mt-6">
          <DeadlinesSection content={content} evaluation={evaluation} checklist={checklist} onChecklist={setChecklist} today={today} />
        </div>
        {remote || requests.needed.length + requests.optional.length === 0 ? null : (
          <Disclosure
            className="no-print mt-8 max-w-4xl border-y border-line"
            title="Union requests for this event"
            meta={<span className="num">{requests.needed.length} needed · {requests.optional.length} to check</span>}
          >
            <div className="mb-4 mt-1"><EventRequestsList plan={requests} /></div>
          </Disclosure>
        )}
      </section>

      <section id="risk" role="tabpanel" aria-labelledby="risk-h" className={`pt-6 ${panel("risk")}`}>
        <h2 id="risk-h" className="text-xl font-semibold">Risk assessment</h2>
        <div className="mt-4">
          <RiskSection items={content.riskItems} onChange={(riskItems) => update({ ...content, riskItems })} />
        </div>
      </section>

      <section id="budget" role="tabpanel" aria-labelledby="budget-h" className={`pt-6 ${panel("budget")}`}>
        <h2 id="budget-h" className="text-xl font-semibold">Budget</h2>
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

      <section id="share" role="tabpanel" aria-labelledby="share-h" className={`pt-6 ${panel("share")}`}>
        <h2 id="share-h" className="text-xl font-semibold">Announcement and member FAQ</h2>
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
        <Disclosure className="no-print mt-8 max-w-prose border-y border-line" title="Try a member question">
          <p className="text-sm text-mute">
            Answers come only from the plan as it was shared. Anything it does not cover is passed to the committee.
          </p>
          <div className="mb-4 mt-3"><MemberFaq planId={planId} /></div>
        </Disclosure>
        )}
      </section>

      <section id="exports" role="tabpanel" aria-labelledby="exports-h" className={`no-print pt-6 ${panel("exports")}`}>
        <h2 id="exports-h" className="text-xl font-semibold">Exports</h2>
        <div className="mt-4">
          <ExportsSection planId={planId} content={content} evaluation={evaluation} checklist={checklist} />
        </div>
      </section>

      <p className="mt-10 max-w-prose border-t border-line pt-5 text-sm text-mute">
        SocOS prepares your submissions; it does not file them. Your union decides, and its own systems remain the
        record. Rules labelled &ldquo;Confirm with your union&rdquo; are our best reading, not published policy.
      </p>
    </div>
  );
}
