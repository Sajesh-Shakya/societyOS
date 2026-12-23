import { lineTotal, summariseBudget } from "../budget";
import { OWNER_ROLE_LABEL, type ChecklistEntry, type PlanContent } from "../event";
import { formatGbp } from "../money";
import { riskScore } from "../risk-library";
import { STATUS_LABEL } from "../rules/evaluate";
import { formatLongDate } from "../rules/presets";
import { getRulebook } from "../rules/registry";
import type { Evaluation } from "../rules/types";

/** Keeps user text inside one table cell and stops it being read as Markdown or HTML. */
export const mdCell = (text: string): string =>
  text.replace(/\\/g, "\\\\").replace(/[|[\]()!`*_#~]/g, "\\$&").replace(/[<>]/g, (c) => (c === "<" ? "&lt;" : "&gt;")).replace(/\s*\n\s*/g, " ");

const row = (cells: Array<string | number>) => `| ${cells.map((c) => mdCell(String(c))).join(" | ")} |`;

export function planMarkdown(
  content: PlanContent,
  evaluation: Evaluation,
  checklist: Readonly<Record<string, ChecklistEntry>> = {},
): string {
  const { facts } = content;
  const book = getRulebook(facts.universityId);
  const budget = summariseBudget(content.budgetItems, facts.headcount);
  const out: string[] = [
    `# ${mdCell(facts.title)}`,
    "",
    `- **Union:** ${book?.name ?? facts.universityId}`,
    `- **Date:** ${facts.eventDate ? formatLongDate(facts.eventDate) : "to be confirmed"}`,
    `- **Location:** ${mdCell(facts.location || "to be confirmed")}`,
    `- **Headcount:** ${facts.headcount}`,
    `- **Status:** ${STATUS_LABEL[evaluation.status]}`,
    `- **Rulebook:** ${evaluation.rulebookId} ${evaluation.rulebookVersion}`,
    "",
    "## Deadlines and checklist",
    "",
  ];
  if (evaluation.requirements.length === 0) out.push("No submissions required.");
  else {
    out.push(row(["Requirement", "Where", "Due", "Owner", "Status", "Confidence"]), row(["---", "---", "---", "---", "---", "---"]));
    for (const r of evaluation.requirements) {
      const entry = checklist[r.id];
      out.push(
        row([
          r.title,
          r.system,
          r.dueDate ? formatLongDate(r.dueDate) : "No fixed deadline",
          OWNER_ROLE_LABEL[entry?.ownerRole ?? r.defaultOwner],
          entry?.status ?? "todo",
          r.confidence === "verified" ? "Verified" : "Confirm with your union",
        ]),
      );
    }
  }
  out.push("", `**Payment route:** ${evaluation.payment.label}. ${evaluation.payment.rationale}`, "", "## Risk assessment", "");
  out.push(row(["Hazard", "Who", "Initial", "Controls", "Residual", "Owner"]), row(["---", "---", "---", "---", "---", "---"]));
  for (const r of content.riskItems) {
    out.push(
      row([
        r.hazard,
        r.whoHarmed,
        riskScore(r.likelihood, r.severity),
        r.controls,
        riskScore(r.residualLikelihood, r.residualSeverity),
        OWNER_ROLE_LABEL[r.ownerRole],
      ]),
    );
  }
  out.push("", "## Budget", "", row(["Type", "Item", "Basis", "Total"]), row(["---", "---", "---", "---"]));
  for (const i of content.budgetItems) {
    out.push(row([i.kind, i.label, i.basis === "per_head" ? `${formatGbp(i.amountGbp)} per head` : "fixed", formatGbp(lineTotal(i, facts.headcount))]));
  }
  out.push(
    "",
    `Income ${formatGbp(budget.income)}, expenses ${formatGbp(budget.expenses)}, net ${formatGbp(budget.net)}.` +
      (budget.breakEvenHeadcount === null ? " Does not break even at this ticket price." : ` Break-even at ${budget.breakEvenHeadcount} attendees.`),
    "",
    "## Member FAQ",
    "",
    ...content.faqItems.flatMap((f) => [`**${mdCell(f.question)}**`, "", mdCell(f.answer), ""]),
    "_Prepared with Society OS. Not legal advice: confirm requirements with your union._",
    "",
  );
  return out.join("\n");
}
