/** Fixed JSON schemas for LLM output (CLAUDE.md invariant #6: user text is untrusted data). */
import { z } from "zod";

const bool = z.boolean().catch(false);
const money = z.coerce.number().finite().min(0).catch(0);
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .catch(null);

export const extractedParamsSchema = z.object({
  title: z.string().min(1).max(120),
  summary: z.string().min(1).max(600),
  eventDate: isoDate,
  headcount: z.coerce.number().int().min(1).max(5000).catch(15),
  estimatedSpendGbp: money,
  sellsTicketsOrMerch: bool,
  ticketPriceGbp: money,
  isOffCampusTrip: bool,
  isSportsCompetition: bool,
  needsRoomBooking: bool,
  involvesExternalCoach: bool,
  isOvernightTrip: bool,
  hasExternalSpeaker: bool,
  isLargePerformance: bool,
  isAdventureSport: bool,
  hasSupplierInvoice: bool,
  isOnlineVendor: bool,
});

export const riskItemSchema = z.object({
  hazard: z.string().min(1).max(200),
  who_harmed: z.string().min(1).max(200),
  initial_score: z.string().min(1).max(40),
  controls: z.string().min(1).max(500),
  residual_score: z.string().min(1).max(40),
});

export const budgetItemSchema = z.object({
  category: z.string().min(1).max(80),
  description: z.string().min(1).max(200),
  amount_gbp: money,
  item_type: z.enum(["income", "expense"]),
  payment_route: z.string().min(1).max(80),
});

export const faqSchema = z.object({
  question_topic: z.string().min(1).max(120),
  answer_text: z.string().min(1).max(500),
});

export const orchestrationSchema = z.object({
  event: extractedParamsSchema,
  risk_items: z.array(riskItemSchema).min(1).transform((a) => a.slice(0, 6)),
  budget_items: z.array(budgetItemSchema).min(1).transform((a) => a.slice(0, 6)),
  event_faqs: z.array(faqSchema).min(1).transform((a) => a.slice(0, 5)),
  whatsapp_announcement: z.string().min(1).max(1200),
});

export const orchestrateRequestSchema = z.object({
  university: z.enum(["imperial", "exeter"]),
  rawInput: z.string().trim().min(5).max(6000),
  mode: z.enum(["plan", "chat_extract"]).optional().default("plan"),
});

export type Orchestration = z.infer<typeof orchestrationSchema>;
