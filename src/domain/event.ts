import { z } from "zod";
import { isIsoDate } from "./calendar/working-days";

/** Roles a committee can assign work to. */
export const OWNER_ROLES = ["chair", "treasurer", "secretary", "trip_officer", "equipment_officer"] as const;
export type OwnerRole = (typeof OWNER_ROLES)[number];
export const OWNER_ROLE_LABEL: Record<OwnerRole, string> = {
  chair: "Chair",
  treasurer: "Treasurer",
  secretary: "Secretary",
  trip_officer: "Trip Officer",
  equipment_officer: "Equipment Officer",
};

export const CHECKLIST_STATUSES = ["todo", "drafted", "submitted", "approved"] as const;
export type ChecklistStatus = (typeof CHECKLIST_STATUSES)[number];

const isoDate = z.string().refine(isIsoDate, "Use a real date in YYYY-MM-DD format");
const money = z.number().finite().min(0).max(1_000_000);

/**
 * The confirmed facts about an event. Everything the rule engine reads is here.
 * `universityId` and `bodyId` are validated against the registry at the API boundary.
 */
export const eventFactsSchema = z.object({
  universityId: z.string().min(1).max(40),
  bodyId: z.string().min(1).max(40),
  title: z.string().trim().min(1).max(120),
  summary: z.string().trim().max(600).default(""),
  location: z.string().trim().max(160).default(""),
  eventDate: isoDate.nullable(),
  headcount: z.number().int().min(1).max(20_000),
  /** Total expected spend. The live budget total replaces this once budget lines exist. */
  estimatedSpendGbp: money,
  ticketPriceGbp: money,
  isTicketed: z.boolean(),
  sellsMerch: z.boolean(),
  /** Tickets sold on a platform other than the union's own. */
  usesExternalTicketing: z.boolean(),
  isOffCampus: z.boolean(),
  isOvernight: z.boolean(),
  isInternational: z.boolean(),
  isCompetition: z.boolean(),
  hasExternalSpeaker: z.boolean(),
  isLargePerformance: z.boolean(),
  isAdventureActivity: z.boolean(),
  needsRoomBooking: z.boolean(),
  hasExternalCoach: z.boolean(),
  hasSupplierInvoice: z.boolean(),
  hasContractOrSponsorship: z.boolean(),
  introducesNewHazards: z.boolean(),
});
export type EventFacts = z.infer<typeof eventFactsSchema>;

export const FACT_FLAGS = [
  "isTicketed",
  "sellsMerch",
  "usesExternalTicketing",
  "isOffCampus",
  "isOvernight",
  "isInternational",
  "isCompetition",
  "hasExternalSpeaker",
  "isLargePerformance",
  "isAdventureActivity",
  "needsRoomBooking",
  "hasExternalCoach",
  "hasSupplierInvoice",
  "hasContractOrSponsorship",
  "introducesNewHazards",
] as const satisfies ReadonlyArray<keyof EventFacts>;
export type FactFlag = (typeof FACT_FLAGS)[number];

export const FACT_FLAG_LABEL: Record<FactFlag, string> = {
  isTicketed: "Sells tickets",
  sellsMerch: "Sells merchandise",
  usesExternalTicketing: "Uses an outside ticketing platform",
  isOffCampus: "Takes place off campus",
  isOvernight: "Includes an overnight stay",
  isInternational: "Travels abroad",
  isCompetition: "Competition or fixture",
  hasExternalSpeaker: "External speaker",
  isLargePerformance: "Large-scale performance",
  isAdventureActivity: "Adventure activity or sport",
  needsRoomBooking: "Needs a campus room booking",
  hasExternalCoach: "External coach or instructor",
  hasSupplierInvoice: "Supplier will invoice",
  hasContractOrSponsorship: "Contract or sponsorship to sign",
  introducesNewHazards: "Hazards not in the annual risk assessment",
};

export function emptyFacts(universityId: string, bodyId: string): EventFacts {
  return {
    universityId,
    bodyId,
    title: "Untitled event",
    summary: "",
    location: "",
    eventDate: null,
    headcount: 20,
    estimatedSpendGbp: 0,
    ticketPriceGbp: 0,
    isTicketed: false,
    sellsMerch: false,
    usesExternalTicketing: false,
    isOffCampus: false,
    isOvernight: false,
    isInternational: false,
    isCompetition: false,
    hasExternalSpeaker: false,
    isLargePerformance: false,
    isAdventureActivity: false,
    needsRoomBooking: false,
    hasExternalCoach: false,
    hasSupplierInvoice: false,
    hasContractOrSponsorship: false,
    introducesNewHazards: false,
  };
}

const score = z.number().int().min(1).max(5);
export const riskItemSchema = z.object({
  hazard: z.string().trim().min(1).max(200),
  whoHarmed: z.string().trim().max(200).default(""),
  likelihood: score,
  severity: score,
  controls: z.string().trim().max(800).default(""),
  residualLikelihood: score,
  residualSeverity: score,
  ownerRole: z.enum(OWNER_ROLES),
});
export type RiskItem = z.infer<typeof riskItemSchema>;

export const budgetItemSchema = z.object({
  kind: z.enum(["income", "expense"]),
  /** `per_head` amounts are multiplied by the attending headcount. */
  basis: z.enum(["fixed", "per_head"]),
  label: z.string().trim().min(1).max(120),
  amountGbp: money,
  /** Marks the per-head income line the break-even calculator treats as the ticket price. */
  isTicket: z.boolean().default(false),
});
export type BudgetItem = z.infer<typeof budgetItemSchema>;

export const faqItemSchema = z.object({
  question: z.string().trim().min(1).max(200),
  answer: z.string().trim().min(1).max(800),
});
export type FaqItem = z.infer<typeof faqItemSchema>;

export const checklistEntrySchema = z.object({
  requirementId: z.string().min(1).max(80),
  ownerRole: z.enum(OWNER_ROLES),
  status: z.enum(CHECKLIST_STATUSES),
  notes: z.string().trim().max(1000).default(""),
});
export type ChecklistEntry = z.infer<typeof checklistEntrySchema>;

export const MAX_RISK_ITEMS = 30;
export const MAX_BUDGET_ITEMS = 40;
export const MAX_FAQ_ITEMS = 30;

/** Everything that makes up a plan, for demo plans and saved events alike. */
export const planContentSchema = z.object({
  facts: eventFactsSchema,
  riskItems: z.array(riskItemSchema).max(MAX_RISK_ITEMS),
  budgetItems: z.array(budgetItemSchema).max(MAX_BUDGET_ITEMS),
  faqItems: z.array(faqItemSchema).max(MAX_FAQ_ITEMS),
});
export type PlanContent = z.infer<typeof planContentSchema>;
