"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Circle, CircleCheck, CircleDot } from "lucide-react";
import { ConfidenceBadge, SourceLink } from "@/components/ui/badges";
import { Drawer } from "@/components/ui/Drawer";
import { CHECKLIST_STATUSES, OWNER_ROLES, OWNER_ROLE_LABEL, type ChecklistEntry, type ChecklistStatus, type PlanContent } from "@/domain/event";
import { buildSubmissionDraft } from "@/domain/drafts";
import { formatLongDate } from "@/domain/rules/presets";
import type { Evaluation, Requirement } from "@/domain/rules/types";
import { CopyButton } from "./CopyButton";
import type { Checklist } from "./usePlanState";

const STATUS_TEXT: Record<ChecklistStatus, string> = {
  todo: "To do",
  drafted: "Drafted",
  submitted: "Submitted",
  approved: "Approved",
};

export const entryFor = (req: Requirement, checklist: Checklist): ChecklistEntry =>
  checklist[req.id] ?? { requirementId: req.id, ownerRole: req.defaultOwner, status: "todo", notes: "" };

const isDone = (s: ChecklistStatus) => s === "submitted" || s === "approved";

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function dueLabel(due: string, today: string): { text: string; tone: string } {
  const days = daysBetween(today, due);
  if (days < 0) return { text: `${-days} day${days === -1 ? "" : "s"} overdue`, tone: "text-stop" };
  if (days === 0) return { text: "Due today", tone: "text-stop" };
  if (days <= 7) return { text: `${days} day${days === 1 ? "" : "s"} left`, tone: "text-warn" };
  return { text: `${days} days left`, tone: "text-mute" };
}

// aria-disabled, not disabled, so focus stays on the button at either end of the list.
const STEP_BTN = "btn-secondary min-h-10 px-3 aria-disabled:cursor-not-allowed aria-disabled:opacity-55";

function why(req: Requirement): string {
  const lead = req.leadCalendar
    ? `. Needs ${req.leadCalendar.count} ${req.leadCalendar.count === 1 ? req.leadCalendar.unit.slice(0, -1) : req.leadCalendar.unit}`
    : req.leadWorkingDays
      ? `. Needs ${req.leadWorkingDays} working days`
      : "";
  return `${req.because.join("; ")}${lead}${lead && req.leadConfidence === "policy-check" ? " (recommended buffer, not a published rule)" : ""}.`;
}

function StatusIcon({ status }: { status: ChecklistStatus }) {
  const Icon = isDone(status) ? CircleCheck : status === "drafted" ? CircleDot : Circle;
  return <Icon aria-hidden size={20} strokeWidth={1.75} className={`shrink-0 ${isDone(status) ? "fx-tick text-go" : "text-faint"}`} />;
}

export function DeadlinesSection({
  content,
  evaluation,
  checklist,
  onChecklist,
  today,
}: {
  content: PlanContent;
  evaluation: Evaluation;
  checklist: Checklist;
  onChecklist: (next: Checklist) => void;
  today: string;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const reqs = evaluation.requirements;
  const update = (req: Requirement, patch: Partial<ChecklistEntry>) =>
    onChecklist({ ...checklist, [req.id]: { ...entryFor(req, checklist), ...patch } });

  if (reqs.length === 0) {
    return (
      <div className="state-go max-w-task">
        <p className="text-lg font-semibold">Nothing to submit for this event.</p>
        <p className="mt-2 text-ink">
          Based on the details you confirmed, your annual paperwork covers it. If the plan changes, edit the details
          above and this list updates.
        </p>
      </div>
    );
  }

  /** Earliest outstanding submission; undated ones come after dated ones. */
  const next = reqs
    .filter((r) => !isDone(entryFor(r, checklist).status))
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"))[0];
  const nextDue = next?.dueDate ? dueLabel(next.dueDate, today) : null;
  const openIndex = reqs.findIndex((r) => r.id === openId);
  const open = openIndex >= 0 ? reqs[openIndex] : null;
  const openEntry = open ? entryFor(open, checklist) : null;
  const draft = open ? buildSubmissionDraft(content, evaluation, open) : "";

  return (
    <div className="max-w-4xl">
      {next ? (
        <div className="lift no-print" aria-labelledby="next-up-h">
          <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-2">
            <h3 id="next-up-h" className="min-w-0 text-lg font-semibold">
              <span className="font-medium text-mute">Do next: </span>
              {next.title}
            </h3>
            <p className="sm:text-right">
              <span className="num block font-medium">{next.dueDate ? `By ${formatLongDate(next.dueDate)}` : "No fixed deadline"}</span>
              {nextDue ? <span className={`block text-sm font-medium ${nextDue.tone}`}>{nextDue.text}</span> : null}
            </p>
          </div>
          <p className="mt-3 max-w-prose leading-relaxed">{next.action}</p>
          {next.confidence === "policy-check" || next.leadConfidence === "policy-check" ? (
            <p className="mt-3 flex flex-wrap gap-2">
              {next.confidence === "policy-check" ? <ConfidenceBadge confidence={next.confidence} /> : null}
              {next.dueDate && next.leadConfidence === "policy-check" ? (
                <span className="pill state-warn">Date is a recommended buffer, not a published rule</span>
              ) : null}
            </p>
          ) : null}
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" className="btn-primary" onClick={() => setOpenId(next.id)}>
              Open details
            </button>
            <button type="button" className="btn-secondary" onClick={() => update(next, { status: "submitted" })}>
              Mark as submitted
            </button>
          </div>
        </div>
      ) : (
        <div className="state-go no-print">
          <p className="font-semibold">Everything is submitted.</p>
          <p className="mt-1 text-ink">Your union decides each one. Update the status here when it replies.</p>
        </div>
      )}

      <h3 className="mt-8 text-sm font-semibold text-mute print:hidden">
        All submissions
      </h3>
      <ol className="mt-1 divide-y divide-line border-b border-line" aria-label="All submissions">
        {reqs.map((req) => {
          const entry = entryFor(req, checklist);
          const done = isDone(entry.status);
          const due = req.dueDate && !done ? dueLabel(req.dueDate, today) : null;
          return (
            <li key={req.id}>
              <button type="button" className="row" aria-haspopup="dialog" onClick={() => setOpenId(req.id)}>
                <StatusIcon status={entry.status} />
                <span className="min-w-0 flex-1">
                  <span className={`block font-semibold ${done ? "text-mute" : ""}`}>{req.title}</span>
                  <span className="block text-sm text-mute">
                    {req.system} · {OWNER_ROLE_LABEL[entry.ownerRole]}
                    {req.confidence === "policy-check" ? " · Confirm with your union" : ""}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="num block text-sm font-medium">
                    {req.dueDate ? formatLongDate(req.dueDate).replace(/^\w+, /, "").replace(/ \d{4}$/, "") : "No date"}
                  </span>
                  <span className={`block text-sm font-medium ${done ? "text-go" : due ? due.tone : "text-mute"}`}>
                    {done || !due ? STATUS_TEXT[entry.status] : due.text}
                  </span>
                </span>
                <ChevronRight aria-hidden size={18} strokeWidth={1.75} className="no-print shrink-0 text-faint" />
              </button>
              <div className="hidden pb-4 pl-8 [overflow-wrap:anywhere] print:block">
                <p className="num text-sm">{req.dueDate ? `By ${formatLongDate(req.dueDate)}` : "No fixed deadline"}</p>
                <p className="mt-1 max-w-prose">{req.action}</p>
                <p className="mt-1 max-w-prose text-sm text-mute">Why: {why(req)}</p>
                {entry.notes ? <p className="mt-1 text-sm text-mute">Notes: {entry.notes}</p> : null}
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <ConfidenceBadge confidence={req.confidence} />
                  <SourceLink source={req.source} />
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <Drawer
        open={open !== null}
        onClose={() => setOpenId(null)}
        title={open?.title ?? ""}
        scrollKey={open?.id}
        meta={
          open ? (
            <>
              Filed in {open.system} · <span className="num">{open.dueDate ? `by ${formatLongDate(open.dueDate)}` : "no fixed deadline"}</span>
            </>
          ) : null
        }
        footer={
          reqs.length > 1 ? (
            <div className="flex items-center justify-between gap-3">
              <button type="button" className={STEP_BTN} aria-disabled={openIndex <= 0} onClick={() => openIndex > 0 && setOpenId(reqs[openIndex - 1].id)}>
                <ChevronLeft aria-hidden size={18} strokeWidth={1.75} />
                Previous
              </button>
              <span className="num text-sm text-mute">{openIndex + 1} of {reqs.length}</span>
              <button type="button" className={STEP_BTN} aria-disabled={openIndex >= reqs.length - 1} onClick={() => openIndex < reqs.length - 1 && setOpenId(reqs[openIndex + 1].id)}>
                Next
                <ChevronRight aria-hidden size={18} strokeWidth={1.75} />
              </button>
            </div>
          ) : undefined
        }
      >
        {open && openEntry ? (
          <div key={open.id} className="reveal space-y-6">
            <div>
              <p className="leading-relaxed">{open.action}</p>
              <p className="mt-2 text-sm leading-relaxed text-mute">
                <span className="font-semibold text-ink">Why: </span>
                {why(open)}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                <ConfidenceBadge confidence={open.confidence} />
                <SourceLink source={open.source} />
              </div>
            </div>

            <div className="grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
              <div>
                <label htmlFor={`status-${open.id}`} className="label">Status</label>
                <select
                  id={`status-${open.id}`}
                  className="field"
                  value={openEntry.status}
                  onChange={(e) => update(open, { status: e.target.value as ChecklistStatus })}
                >
                  {CHECKLIST_STATUSES.map((s) => (
                    <option key={s} value={s}>{STATUS_TEXT[s]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`owner-${open.id}`} className="label">Owner</label>
                <select
                  id={`owner-${open.id}`}
                  className="field"
                  value={openEntry.ownerRole}
                  onChange={(e) => update(open, { ownerRole: e.target.value as ChecklistEntry["ownerRole"] })}
                >
                  {OWNER_ROLES.map((r) => (
                    <option key={r} value={r}>{OWNER_ROLE_LABEL[r]}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor={`notes-${open.id}`} className="label">Notes</label>
                <input
                  id={`notes-${open.id}`}
                  className="field"
                  maxLength={1000}
                  value={openEntry.notes}
                  onChange={(e) => update(open, { notes: e.target.value })}
                  placeholder="Waiting on coach quote…"
                />
              </div>
            </div>

            <div className="border-t border-line pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-semibold">Submission draft</h3>
                <CopyButton text={draft} label="Copy draft" />
              </div>
              <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded border border-line bg-wash p-3 font-mono text-[13px] leading-relaxed" tabIndex={0}>
                {draft}
              </pre>
              <p className="mt-2 text-sm text-mute">Paste into {open.system} and check it before you submit.</p>
            </div>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
