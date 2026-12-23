import { lineTotal } from "../budget";
import { OWNER_ROLE_LABEL, type ChecklistEntry, type PlanContent } from "../event";
import { riskScore } from "../risk-library";
import type { Evaluation } from "../rules/types";

type Cell = string | number | null;

/**
 * Spreadsheet apps run cells that start with = + - @ (or tab / carriage return) as formulas.
 * Text cells with those prefixes get a leading apostrophe so they stay text. Numbers are never
 * prefixed: they are produced by our own code, not typed by a user.
 */
export function csvCell(value: Cell): string {
  if (value === null) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  const safe = /^[\s]*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const toCsv = (rows: Cell[][]): string => rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";

export function riskCsv(content: PlanContent): string {
  return toCsv([
    ["Hazard", "Who might be harmed", "Likelihood", "Severity", "Initial score", "Controls", "Residual likelihood", "Residual severity", "Residual score", "Owner"],
    ...content.riskItems.map((r): Cell[] => [
      r.hazard,
      r.whoHarmed,
      r.likelihood,
      r.severity,
      riskScore(r.likelihood, r.severity),
      r.controls,
      r.residualLikelihood,
      r.residualSeverity,
      riskScore(r.residualLikelihood, r.residualSeverity),
      OWNER_ROLE_LABEL[r.ownerRole],
    ]),
  ]);
}

export function budgetCsv(content: PlanContent): string {
  const { headcount } = content.facts;
  return toCsv([
    ["Type", "Item", "Basis", "Amount (GBP)", "Headcount", "Total (GBP)"],
    ...content.budgetItems.map((i): Cell[] => [
      i.kind === "income" ? "Income" : "Expense",
      i.label,
      i.basis === "per_head" ? "Per head" : "Fixed",
      i.amountGbp,
      i.basis === "per_head" ? headcount : null,
      lineTotal(i, headcount),
    ]),
  ]);
}

export function checklistCsv(evaluation: Evaluation, checklist: Readonly<Record<string, ChecklistEntry>>): string {
  return toCsv([
    ["Requirement", "System", "Due date", "Owner", "Status", "Notes", "Confidence", "Source"],
    ...evaluation.requirements.map((r): Cell[] => {
      const entry = checklist[r.id];
      return [
        r.title,
        r.system,
        r.dueDate,
        OWNER_ROLE_LABEL[entry?.ownerRole ?? r.defaultOwner],
        entry?.status ?? "todo",
        entry?.notes ?? "",
        r.confidence === "verified" ? "Verified" : "Confirm with your union",
        r.source?.url ?? "",
      ];
    }),
  ]);
}
