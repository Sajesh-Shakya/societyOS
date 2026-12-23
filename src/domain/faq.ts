import { summariseBudget } from "./budget";
import type { FaqItem, PlanContent } from "./event";
import { formatGbp } from "./money";
import { formatLongDate } from "./rules/presets";
import { getRulebook } from "./rules/registry";

export const UNKNOWN_REPLY =
  "The committee hasn't confirmed that yet. I've passed your question on so they can answer it.";
export const MAX_QUESTION_CHARS = 300;

/**
 * FAQs written from confirmed facts only. No model is involved, so an FAQ can never state a price,
 * date or place the committee did not enter.
 */
export function generateFaqs(content: PlanContent): FaqItem[] {
  const { facts, budgetItems } = content;
  const book = getRulebook(facts.universityId);
  const faqs: FaqItem[] = [];

  if (facts.eventDate) {
    faqs.push({ question: "When is it?", answer: `${facts.title} is on ${formatLongDate(facts.eventDate)}.` });
  }
  if (facts.location) faqs.push({ question: "Where is it?", answer: `It takes place at ${facts.location}.` });

  const ticket = summariseBudget(budgetItems, facts.headcount).ticketPrice || facts.ticketPriceGbp;
  if (facts.isTicketed || ticket > 0) {
    const where =
      book?.id === "imperial"
        ? "Tickets are sold through the Union shop."
        : book?.id === "exeter"
          ? "Tickets go on sale on FIXR once the event is approved."
          : "";
    faqs.push({
      question: "How much does it cost?",
      answer: ticket > 0 ? `${formatGbp(ticket)} per person. ${where}`.trim() : `The price is still being confirmed. ${where}`.trim(),
    });
  } else {
    faqs.push({ question: "How much does it cost?", answer: "It is free for members." });
  }

  faqs.push({ question: "How many places are there?", answer: `We are planning for about ${facts.headcount} people.` });

  if (facts.isOvernight) {
    faqs.push({
      question: "Is it overnight?",
      answer: "Yes, this includes an overnight stay. The committee will share accommodation details before the trip.",
    });
  }
  if (facts.summary) faqs.push({ question: "What is the plan?", answer: facts.summary });
  return faqs;
}

const STOP = new Set(
  "a an the is it are was were be do does did can could will would should i we you me my our your to of in on at for and or if so that this there what when where which who how much many any some with about from have has get need".split(" "),
);

/** Lowercase word stems, without stop words. */
export function keywords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z£0-9']+/g) ?? [])
    .map((w) => w.replace(/'s$/, "").replace(/(ing|es|s)$/, ""))
    .filter((w) => w.length > 1 && !STOP.has(w));
}

const TOPICS: Array<{ ask: RegExp; faq: RegExp }> = [
  { ask: /\b(when|what (day|date)|which day|date)\b/i, faq: /^when\b/i },
  { ask: /\b(where|location|venue|address|place is)\b/i, faq: /^where\b/i },
  { ask: /\b(how much|cost|price|pay|ticket|fee|free)\b/i, faq: /cost/i },
  { ask: /\b(how many|spaces|places|spots|capacity|sold out)\b/i, faq: /places/i },
  { ask: /\b(overnight|stay(ing)?|accommodation|sleep)\b/i, faq: /overnight/i },
  { ask: /\b(what('s| is) (the plan|happening|it)|about|itinerary|schedule)\b/i, faq: /plan/i },
];

/** Questions the generated FAQs never cover; a topic match here would answer a different question. */
const OFF_PLAN = /\b(refunds?|cancel\w*|on sale|sales?|deadline|sign[- ]?ups?|buy|book(ing)?|transfer|resell|bring (a |my )?guests?|guests? (pay|price|rate|tickets?|cost)|plus one|bring a friend|dress code|what time|start time)\b/i;

/**
 * Deterministic answer: a topic match first, then word overlap with an FAQ's own question.
 * Returns null when nothing in the plan answers the question.
 */
export function answerFromFaqs(question: string, faqItems: readonly FaqItem[]): string | null {
  for (const topic of TOPICS) {
    if (OFF_PLAN.test(question)) break;
    if (!topic.ask.test(question)) continue;
    const hit = faqItems.find((f) => topic.faq.test(f.question));
    if (hit) return hit.answer;
  }
  const asked = new Set(keywords(question));
  if (asked.size === 0) return null;
  let best: { item: FaqItem; score: number } | null = null;
  for (const item of faqItems) {
    const words = new Set(keywords(item.question));
    if (words.size === 0) continue;
    const shared = [...words].filter((w) => asked.has(w)).length;
    const score = shared / words.size;
    if (shared > 0 && score >= 0.5 && (!best || score > best.score)) best = { item, score };
  }
  return best?.item.answer ?? null;
}

const MONTHS = "january february march april may june july august september october november december".split(" ");
const DAYS = "monday tuesday wednesday thursday friday saturday sunday".split(" ");

const num = (n: string) => String(Number(n.replace(/,/g, "")));

/**
 * Checkable claims, typed so a number cannot change role: "£22" is not grounded by "22 players",
 * and "7pm" is not grounded by "7 nights".
 */
function claims(text: string): string[] {
  const lower = text.toLowerCase();
  const out: string[] = [];
  let rest = lower.replace(/£\s?(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s?(?:pounds?|quid|gbp)\b/g, (_, a?: string, b?: string) => {
    out.push(`money:${num(a ?? b ?? "")}`);
    return " ";
  });
  rest = rest.replace(/\b(\d{1,2})(?:[:.](\d{2}))?\s?(am|pm)\b|\b(\d{1,2}):(\d{2})\b/g, (_, h, m, ap, h24, m24) => {
    const hour = h24 !== undefined ? Number(h24) : (Number(h) % 12) + (ap === "pm" ? 12 : 0);
    out.push(`time:${hour}:${m24 ?? m ?? "00"}`);
    return " ";
  });
  for (const n of rest.match(/\d[\d,]*(?:\.\d+)?/g) ?? []) out.push(`n:${num(n)}`);
  for (const w of [...MONTHS, ...DAYS]) if (new RegExp(`\\b${w}\\b`).test(lower)) out.push(w);
  if (/\bfree\b(?!\s+(parking|time|period))/.test(lower.replace(/[a-z]+-free\b/g, " "))) out.push("free");
  return out;
}

/** Text an answer is allowed to draw on. */
export function groundingText(content: PlanContent): string {
  const { facts } = content;
  return [
    facts.title,
    facts.summary,
    facts.location,
    facts.eventDate ? formatLongDate(facts.eventDate) : "",
    String(facts.headcount),
    `£${facts.ticketPriceGbp}`,
    ...content.faqItems.flatMap((f) => [f.question, f.answer]),
  ].join("\n");
}

/**
 * True when every number, month and weekday in the answer also appears in the grounding text.
 * A model that invents "£12", "7pm" or "Friday" fails and the caller sends UNKNOWN_REPLY instead.
 */
export function isGrounded(answer: string, grounding: string): boolean {
  const allowed = new Set(claims(grounding));
  return claims(answer).every((c) => allowed.has(c));
}
