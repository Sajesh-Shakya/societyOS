export type University = "imperial" | "exeter";
export type Severity = "BLOCKER" | "ACTION_REQUIRED" | "INFO";
export type ReadinessStatus = "READY" | "ACTION_REQUIRED";

/** Event parameters extracted (by the LLM, as untrusted data) and fed to the deterministic rules engine. */
export interface ExtractedEventParams {
  university: University;
  title: string;
  summary: string;
  /** ISO date (YYYY-MM-DD) or null when unknown. */
  eventDate: string | null;
  headcount: number;
  estimatedSpendGbp: number;
  sellsTicketsOrMerch: boolean;
  ticketPriceGbp: number;
  isOffCampusTrip: boolean;
  isSportsCompetition: boolean;
  needsRoomBooking: boolean;
  involvesExternalCoach: boolean;
  isOvernightTrip: boolean;
  hasExternalSpeaker: boolean;
  isLargePerformance: boolean;
  isAdventureSport: boolean;
  /** Paying a supplier who will send an invoice (drives Purchase Order routing). */
  hasSupplierInvoice: boolean;
  /** Paying an online / card-only vendor with no invoice. */
  isOnlineVendor: boolean;
}

export interface ComplianceFlag {
  id: string;
  title: string;
  severity: Severity;
  leadTimeWorkingDays: number | null;
  /** ISO date by which the submission must be made, or null if the event date is unknown / no lead time. */
  dueDate: string | null;
  actionRequired: string;
  citationTitle: string;
  citationUrl: string;
}

export interface PaymentRouting {
  route: "Purchase Order" | "Union Credit Card" | "Expense Claim" | "FIXR Ticketing" | "Guild Finance";
  rationale: string;
  leadTimeWorkingDays: number | null;
  warning: string | null;
}

export interface RulesResult {
  readinessStatus: ReadinessStatus;
  flags: ComplianceFlag[];
  paymentRouting: PaymentRouting;
}

export interface RiskItem {
  id?: string;
  hazard: string;
  who_harmed: string;
  initial_score: string;
  controls: string;
  residual_score: string;
}

export interface BudgetItem {
  id?: string;
  category: string;
  description: string;
  amount_gbp: number;
  item_type: "income" | "expense";
  payment_route: string;
}

export interface FaqItem {
  id?: string;
  question_topic: string;
  answer_text: string;
}

export interface EventPlan {
  id: string;
  university: University;
  title: string;
  summary: string;
  event_date: string | null;
  headcount: number;
  estimated_spend_gbp: number;
  readiness_status: ReadinessStatus;
  compliance_flags: ComplianceFlag[];
  whatsapp_announcement: string;
  is_demo: boolean;
  created_at?: string;
}

export interface Telemetry {
  provider: string;
  model: string;
  latencyMs: number;
  tokensPerSec: number | null;
}

export interface PlanBundle {
  plan: EventPlan;
  riskItems: RiskItem[];
  budgetItems: BudgetItem[];
  faqs: FaqItem[];
}
