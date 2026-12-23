import { summariseBudget } from "./budget";
import type { PlanContent } from "./event";
import { FACT_FLAGS, FACT_FLAG_LABEL } from "./event";
import { formatGbp } from "./money";
import { formatLongDate } from "./rules/presets";
import { getRulebook } from "./rules/registry";
import type { Evaluation, Requirement } from "./rules/types";
import { riskScore } from "./risk-library";

/**
 * Plain-text draft to paste into the union's own form. Society OS never submits anything itself:
 * the union system stays the system of record.
 */
export function buildSubmissionDraft(content: PlanContent, evaluation: Evaluation, requirement: Requirement): string {
  const { facts } = content;
  const book = getRulebook(facts.universityId);
  const budget = summariseBudget(content.budgetItems, facts.headcount);
  const lines = [
    `${requirement.title}: ${facts.title}`,
    `For: ${book?.name ?? facts.universityId} (${requirement.system})`,
    requirement.dueDate ? `Submit by: ${formatLongDate(requirement.dueDate)}` : "Submit by: no fixed deadline",
    "",
    "EVENT",
    `Date: ${facts.eventDate ? formatLongDate(facts.eventDate) : "to be confirmed"}`,
    `Location: ${facts.location || "to be confirmed"}`,
    `Expected attendance: ${facts.headcount}`,
    `Description: ${facts.summary || "to be added"}`,
    `Activity type: ${FACT_FLAGS.filter((f) => facts[f]).map((f) => FACT_FLAG_LABEL[f]).join("; ") || "On-campus society activity"}`,
    "",
    "WHY THIS IS REQUIRED",
    ...requirement.because.map((b) => `- ${b}`),
    "",
    "FINANCE",
    `Total expected spend: ${formatGbp(evaluation.spendGbp)}`,
    `Expected income: ${formatGbp(budget.income)}`,
    `Net position: ${formatGbp(budget.net)}`,
    `Payment route: ${evaluation.payment.label}`,
  ];
  if (content.riskItems.length > 0) {
    lines.push("", "KEY RISKS AND CONTROLS");
    for (const r of content.riskItems) {
      lines.push(
        `- ${r.hazard} (initial ${riskScore(r.likelihood, r.severity)}, residual ${riskScore(r.residualLikelihood, r.residualSeverity)}): ${r.controls}`,
      );
    }
  }
  lines.push("", "Draft prepared with Society OS. Check every detail before submitting.");
  return lines.join("\n");
}
