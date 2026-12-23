"use client";

import { downloadText, slugify } from "@/client/api";
import type { PlanContent } from "@/domain/event";
import { budgetCsv, checklistCsv, riskCsv } from "@/domain/exports/csv";
import { buildIcs } from "@/domain/exports/ics";
import { planMarkdown } from "@/domain/exports/markdown";
import type { Evaluation } from "@/domain/rules/types";
import type { Checklist } from "./usePlanState";

export function ExportsSection({
  planId,
  content,
  evaluation,
  checklist,
}: {
  planId: string;
  content: PlanContent;
  evaluation: Evaluation;
  checklist: Checklist;
}) {
  const slug = slugify(content.facts.title);
  const hasDeadlines = evaluation.requirements.some((r) => r.dueDate);
  const files = [
    {
      name: "Deadlines calendar",
      detail: hasDeadlines ? "Each deadline with a reminder two days before. Opens in Google, Apple or Outlook calendar." : "Add an event date to get calendar deadlines.",
      ext: ".ics",
      disabled: !hasDeadlines && !content.facts.eventDate,
      run: () => downloadText(`${slug}-deadlines.ics`, buildIcs(planId, content, evaluation, new Date()), "text/calendar"),
    },
    {
      name: "Risk assessment",
      detail: "Hazards, controls and scores, ready to paste into your union's form.",
      ext: ".csv",
      disabled: content.riskItems.length === 0,
      run: () => downloadText(`${slug}-risk-assessment.csv`, riskCsv(content), "text/csv"),
    },
    {
      name: "Budget",
      detail: "Every line with totals at your expected attendance.",
      ext: ".csv",
      disabled: content.budgetItems.length === 0,
      run: () => downloadText(`${slug}-budget.csv`, budgetCsv(content), "text/csv"),
    },
    {
      name: "Checklist",
      detail: "Submissions with owner, status and due date.",
      ext: ".csv",
      disabled: evaluation.requirements.length === 0,
      run: () => downloadText(`${slug}-checklist.csv`, checklistCsv(evaluation, checklist), "text/csv"),
    },
    {
      name: "Whole plan",
      detail: "One document for your committee drive or handover folder.",
      ext: ".md",
      disabled: false,
      run: () => downloadText(`${slug}-plan.md`, planMarkdown(content, evaluation, checklist), "text/markdown"),
    },
  ];

  return (
    <div>
      <ul className="divide-y divide-line border-y border-line">
        {files.map((f) => (
          <li key={f.name} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="font-semibold">
                {f.name} <span className="font-mono text-sm font-normal text-mute">{f.ext}</span>
              </p>
              <p className="text-sm text-mute">{f.detail}</p>
            </div>
            <button type="button" className="btn-secondary" disabled={f.disabled} onClick={f.run}>
              Download<span className="sr-only"> {f.name}</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn-quiet -ml-2.5 mt-3" onClick={() => window.print()}>
        Print or save as PDF
      </button>
    </div>
  );
}
