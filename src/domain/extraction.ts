import { z } from "zod";
import { isIsoDate } from "./calendar/working-days";
import {
  budgetItemSchema,
  emptyFacts,
  FACT_FLAGS,
  MAX_BUDGET_ITEMS,
  MAX_RISK_ITEMS,
  planContentSchema,
  riskItemSchema,
  type BudgetItem,
  type EventFacts,
  type FactFlag,
  type PlanContent,
} from "./event";
import { summariseBudget } from "./budget";
import { generateFaqs } from "./faq";
import { roundGbp } from "./money";
import { starterRiskItems } from "./risk-library";

export const MAX_INPUT_CHARS = 6000;
export const INPUT_MODES = ["describe", "chat"] as const;
export type InputMode = (typeof INPUT_MODES)[number];

/** Facts that change deadlines or thresholds. If one is missing we ask instead of guessing. */
export const CRITICAL_FIELDS = ["eventDate", "headcount", "estimatedSpendGbp"] as const;
export type CriticalField = (typeof CRITICAL_FIELDS)[number];

const flags = Object.fromEntries(FACT_FLAGS.map((f) => [f, z.boolean().catch(false)])) as Record<
  FactFlag,
  z.ZodCatch<z.ZodBoolean>
>;

const nullableNumber = z.number().finite().nonnegative().nullable().catch(null);

/**
 * What an extractor (live model or heuristics) may return. Deliberately forgiving: anything missing or
 * malformed becomes null/false/empty and is then either asked for or filled by deterministic code.
 */
export const extractionSchema = z.object({
  title: z.string().trim().max(120).catch(""),
  summary: z.string().trim().max(600).catch(""),
  location: z.string().trim().max(160).catch(""),
  eventDate: z.string().nullable().catch(null),
  headcount: nullableNumber,
  estimatedSpendGbp: nullableNumber,
  ticketPriceGbp: nullableNumber,
  ...flags,
  riskItems: z.array(z.unknown()).catch([]),
  budgetItems: z.array(z.unknown()).catch([]),
});
export type Extraction = z.infer<typeof extractionSchema>;

const keepValid = <T>(schema: z.ZodType<T>, items: unknown[], max: number): T[] =>
  items.flatMap((item) => {
    const parsed = schema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  }).slice(0, max);

/** Facts that follow from other facts. Applied after extraction and after every user edit. */
export function normaliseFacts(facts: EventFacts): EventFacts {
  const f = { ...facts };
  if (f.isInternational) f.isOffCampus = true;
  // A member contribution is not a ticket sale, so a price alone never implies ticketing.
  if (f.usesExternalTicketing) f.isTicketed = true;
  if (!f.isTicketed) f.usesExternalTicketing = false;
  f.estimatedSpendGbp = roundGbp(f.estimatedSpendGbp);
  f.ticketPriceGbp = roundGbp(f.ticketPriceGbp);
  return f;
}

export interface DraftPlan {
  content: PlanContent;
  /** Critical facts the text did not state. The UI asks for exactly these. */
  missing: CriticalField[];
}

/**
 * Turns raw extractor output into a valid plan. The university and sub-body come from the request,
 * never from the extractor.
 */
export function toDraftPlan(raw: unknown, universityId: string, bodyId: string, sourceText = ""): DraftPlan {
  const x = extractionSchema.parse(typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw : {});
  const base = emptyFacts(universityId, bodyId);

  const budgetItems = keepValid<BudgetItem>(budgetItemSchema, x.budgetItems, MAX_BUDGET_ITEMS);
  const ticketLine = budgetItems.find((i) => i.kind === "income" && i.isTicket);
  const eventDate = isIsoDate(x.eventDate) ? x.eventDate : null;
  const headcount = x.headcount !== null && x.headcount >= 1 ? Math.min(20_000, Math.round(x.headcount)) : null;

  // Itemised costs are the spend the thresholds are tested against, matching the live budget in the
  // workspace. The extractor's own total is only used when there are no cost lines, and per-head
  // costs cannot be totalled until the headcount is known.
  const expenses = budgetItems.filter((i) => i.kind === "expense");
  const needsHeadcount = headcount === null && expenses.some((i) => i.basis === "per_head");
  // Without a headcount the fixed costs are a floor: enough to trigger a threshold, never to clear one.
  const itemised = expenses.length > 0 ? summariseBudget(budgetItems, headcount ?? 0).expenses : null;
  // A stated total above the itemised lines wins: an incomplete list must not clear a threshold.
  const spend = itemised === null ? x.estimatedSpendGbp : Math.max(itemised, x.estimatedSpendGbp ?? 0);

  const missing: CriticalField[] = [];
  if (!eventDate) missing.push("eventDate");
  if (headcount === null) missing.push("headcount");
  if (spend === null || needsHeadcount) missing.push("estimatedSpendGbp");

  const facts = normaliseFacts({
    ...base,
    ...Object.fromEntries(FACT_FLAGS.map((f) => [f, x[f]])),
    title: x.title || base.title,
    summary: x.summary,
    location: x.location,
    eventDate,
    headcount: headcount ?? base.headcount,
    estimatedSpendGbp: Math.min(1_000_000, spend ?? 0),
    ticketPriceGbp: Math.min(1_000_000, x.ticketPriceGbp ?? ticketLine?.amountGbp ?? 0),
  });

  const riskItems = keepValid(riskItemSchema, x.riskItems, MAX_RISK_ITEMS);
  const draft: PlanContent = {
    facts,
    riskItems: riskItems.length >= 3 ? riskItems : starterRiskItems(facts, sourceText),
    budgetItems,
    faqItems: [],
  };
  draft.faqItems = generateFaqs(draft);
  return { content: planContentSchema.parse(draft), missing };
}
