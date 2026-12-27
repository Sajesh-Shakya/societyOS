"use client";

import { useState } from "react";
import { ConfidenceBadge, SourceLink } from "@/components/ui/badges";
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
  const [openDraft, setOpenDraft] = useState<string | null>(null);
  const update = (req: Requirement, patch: Partial<ChecklistEntry>) =>
    onChecklist({ ...checklist, [req.id]: { ...entryFor(req, checklist), ...patch } });

  if (evaluation.requirements.length === 0) {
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

  return (
    <ol className="max-w-4xl divide-y divide-line border-y border-line">
      {evaluation.requirements.map((req) => {
        const entry = entryFor(req, checklist);
        const done = entry.status === "submitted" || entry.status === "approved";
        const due = req.dueDate && !done ? dueLabel(req.dueDate, today) : null;
        const draftOpen = openDraft === req.id;
        const draft = draftOpen ? buildSubmissionDraft(content, evaluation, req) : "";
        return (
          <li key={req.id} className="py-6">
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
              <div className="min-w-0">
                <h3 className="text-lg font-semibold">{req.title}</h3>
                <p className="mt-0.5 text-sm text-mute">Filed in {req.system}</p>
              </div>
              <div className="sm:text-right">
                <p className="num font-medium">{req.dueDate ? `By ${formatLongDate(req.dueDate)}` : "No fixed deadline"}</p>
                {due ? <p className={`text-sm font-medium ${due.tone}`}>{due.text}</p> : null}
                {done ? <p className="text-sm font-medium text-go">{STATUS_TEXT[entry.status]}</p> : null}
              </div>
            </div>

            <p className="mt-3 max-w-prose leading-relaxed">{req.action}</p>
            <p className="mt-2 max-w-prose text-sm text-mute">
              <span className="font-semibold text-ink">Why: </span>
              {req.because.join("; ")}
              {req.leadCalendar
                ? `. Needs ${req.leadCalendar.count} ${req.leadCalendar.count === 1 ? req.leadCalendar.unit.slice(0, -1) : req.leadCalendar.unit}`
                : req.leadWorkingDays
                  ? `. Needs ${req.leadWorkingDays} working days`
                  : ""}
              {req.leadConfidence === "policy-check" ? " (recommended buffer, not a published rule)" : ""}.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <ConfidenceBadge confidence={req.confidence} />
              <SourceLink source={req.source} />
            </div>

            <div className="no-print mt-4 grid gap-3 sm:grid-cols-[10rem_12rem_1fr]">
              <div>
                <label htmlFor={`status-${req.id}`} className="label">Status</label>
                <select
                  id={`status-${req.id}`}
                  className="field-sm w-full"
                  value={entry.status}
                  onChange={(e) => update(req, { status: e.target.value as ChecklistStatus })}
                >
                  {CHECKLIST_STATUSES.map((s) => (
                    <option key={s} value={s}>{STATUS_TEXT[s]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`owner-${req.id}`} className="label">Owner</label>
                <select
                  id={`owner-${req.id}`}
                  className="field-sm w-full"
                  value={entry.ownerRole}
                  onChange={(e) => update(req, { ownerRole: e.target.value as ChecklistEntry["ownerRole"] })}
                >
                  {OWNER_ROLES.map((r) => (
                    <option key={r} value={r}>{OWNER_ROLE_LABEL[r]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`notes-${req.id}`} className="label">Notes</label>
                <input
                  id={`notes-${req.id}`}
                  className="field-sm w-full"
                  maxLength={1000}
                  value={entry.notes}
                  onChange={(e) => update(req, { notes: e.target.value })}
                  placeholder="Waiting on coach quote…"
                />
              </div>
            </div>

            <div className="no-print mt-3">
              <button
                type="button"
                className="btn-quiet -ml-2.5"
                aria-expanded={draftOpen}
                aria-controls={`draft-${req.id}`}
                onClick={() => setOpenDraft(draftOpen ? null : req.id)}
              >
                {draftOpen ? "Hide submission draft" : "Show submission draft"}
              </button>
              {draftOpen ? (
                <div id={`draft-${req.id}`} className="mt-2">
                  <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded border border-line bg-wash p-3 font-mono text-[13px] leading-relaxed">
                    {draft}
                  </pre>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <CopyButton text={draft} label="Copy draft" />
                    <p className="text-sm text-mute">Paste into {req.system} and check it before you submit.</p>
                  </div>
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
