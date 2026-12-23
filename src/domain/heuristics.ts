import { addDays, isIsoDate } from "./calendar/working-days";
import type { BudgetItem, FactFlag } from "./event";
import type { InputMode } from "./extraction";

/**
 * Keyword and pattern extraction with no model. Powers MOCK_AI and is the fallback when the live
 * provider times out or returns unusable output. It only reports what the text states: anything it
 * cannot find is left null so the user is asked.
 */

const FLAG_PATTERNS: Record<FactFlag, RegExp> = {
  isTicketed: /\bticket|fixr\b|entry fee/i,
  sellsMerch: /\bmerch|hoodie|fleece|t-?shirt|\bstash\b|kit order/i,
  usesExternalTicketing: /\b(fixr|eventbrite|fatsoma|ticket ?tailor|skiddle)\b/i,
  isOffCampus: /\baway\b|\btrip\b|\btour\b|travel|coach hire|hired coach|minibus|\bhotel\b|hostel|off[- ]campus|city centre|\blodge\b/i,
  isOvernight: /overnight|\b(one|two|three|\d+) nights?\b|hostel|\blodge\b|camping|weekend (trip|away)/i,
  isInternational: /\babroad\b|international|overseas|\bflights?\b|\b(france|spain|germany|italy|netherlands|amsterdam|paris|berlin|barcelona|prague|budapest|alps)\b/i,
  isCompetition: /\bbucs\b|fixture|tournament|competition|\bleague\b|\bvarsity\b|\bmatch\b/i,
  hasExternalSpeaker: /speaker|guest lecture|keynote|panell?ist/i,
  isLargePerformance: /concert|performance|musical|\bgig\b|\bshow\b|production/i,
  isAdventureActivity: /\bsurf|climb|\bski|snowboard|kayak|canoe|sailing|caving|mountaineer|scuba|diving|paraglid|skydiv|\bhik(e|ing)\b|coasteer/i,
  needsRoomBooking: /book(ing)? (a |the )?(room|lecture theatre|hall)|room booking|need (a |the )?(room|lecture theatre)/i,
  hasExternalCoach: /external (coach|instructor)|instructors?\b|\bcoaching\b/i,
  hasSupplierInvoice: /invoice|supplier|\bquote\b/i,
  hasContractOrSponsorship: /contract|sponsor/i,
  introducesNewHazards: /pyro|firework|\bbbq\b|barbecue|inflatable|bonfire/i,
};

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const NEGATED = /\b(no|not|never|without|isn't|won't|aren't|don't|ruled out|instead of|rather than)\b(?![^.!?\n]*(?:,|;|\bbut\b))[^.!?\n]{0,24}$/i;

/** True when the pattern occurs at least once without a negation just before it ("not off campus"). */
function statedPositively(pattern: RegExp, text: string): boolean {
  for (const m of text.matchAll(new RegExp(pattern.source, "gi"))) {
    if (!NEGATED.test(text.slice(0, m.index))) return true;
  }
  return false;
}

const MONTH_RE = MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join("|");

const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** First date in the text. Year-less dates resolve to the next occurrence on or after `today`. */
export function findDate(text: string, today: string): string | null {
  const resolve = (day: number, month: number, year?: number): string | null => {
    if (year) {
      const candidate = iso(year, month, day);
      return isIsoDate(candidate) ? candidate : null;
    }
    const thisYear = Number(today.slice(0, 4));
    for (const y of [thisYear, thisYear + 1]) {
      const candidate = iso(y, month, day);
      if (isIsoDate(candidate) && candidate >= today) return candidate;
    }
    return null;
  };
  const monthNumber = (word: string) => MONTHS.findIndex((m) => m.startsWith(word.toLowerCase().slice(0, 3))) + 1;

  // Every format is tried and the date written first in the text wins, whatever its format.
  const candidates: Array<{ index: number; date: string | null }> = [];
  const explicit = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (explicit) candidates.push({ index: explicit.index ?? 0, date: isIsoDate(explicit[0]) ? explicit[0] : null });
  const dayFirst = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTH_RE}|sept)\\b\\.?,?(?: (\\d{4}))?`, "i"));
  if (dayFirst) {
    candidates.push({
      index: dayFirst.index ?? 0,
      date: resolve(Number(dayFirst[1]), monthNumber(dayFirst[2]), dayFirst[3] ? Number(dayFirst[3]) : undefined),
    });
  }
  const monthFirst = text.match(new RegExp(`\\b(${MONTH_RE}|sept)\\b\\.? (\\d{1,2})(?!\\d)(?:st|nd|rd|th)?,?(?: (\\d{4}))?`, "i"));
  if (monthFirst) {
    candidates.push({
      index: monthFirst.index ?? 0,
      date: resolve(Number(monthFirst[2]), monthNumber(monthFirst[1]), monthFirst[3] ? Number(monthFirst[3]) : undefined),
    });
  }
  // Not "24/7" or "1/2 price".
  const slash = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4})\b|\b(?!\/)(?!\s*(?:price|off|of|way|term)\b))/i);
  // "24/7" without a year is opening hours, not 24 July.
  if (slash && !(slash[3] === undefined && slash[0] === "24/7")) {
    const year = slash[3] ? Number(slash[3].length === 2 ? `20${slash[3]}` : slash[3]) : undefined;
    candidates.push({ index: slash.index ?? 0, date: resolve(Number(slash[1]), Number(slash[2]), year) });
  }
  const first = candidates.filter((c) => c.date !== null).sort((x, y) => x.index - y.index)[0];
  if (first) return first.date;
  if (/\btomorrow\b/i.test(text)) return addDays(today, 1);
  return null;
}

const PEOPLE = "guests?|members?|people|players?|attendees|students|participants|freshers|tickets|fleeces|hoodies|shirts|of us";

export function findHeadcount(text: string): number | null {
  const counted = text.match(new RegExp(`(?<![a-wyz\\d_,.£]|[a-z\\d]x|\\bunder[ -])(\\d{1,3}(?:,\\d{3})+|\\d{1,5})\\s+(?:[a-z-]+\\s+){0,2}(?:${PEOPLE})\\b`, "i"));
  if (counted) return Number(counted[1].replace(/,/g, ""));
  // "2x90 players": batches of people, when no plain total is stated.
  const batches = text.match(new RegExp(`\\b(\\d{1,3})\\s?x\\s?(\\d{1,5})\\s+(?:[a-z-]+\\s+){0,2}(?:${PEOPLE})\\b`, "i"));
  if (batches) return Number(batches[1]) * Number(batches[2]);
  const approx = text.match(/\b(?:about|around|roughly|approx(?:imately)?|for|expecting|capacity(?: of)?)\s+(\d{1,5})\b(?!\s*(?:each|per|pounds|quid|[ap]m|working|days?|weeks?|hours?|nights?))/i);
  return approx ? Number(approx[1]) : null;
}

const AMOUNT = /£\s?(\d[\d,]*(?:\.\d{1,2})?)(k)?/i;
const toNumber = (digits: string, k?: string) => Number(digits.replace(/,/g, "")) * (k ? 1000 : 1);
/** "£300-£900", "£300 to £900": the upper end is the figure that decides whether approval is needed. */
const RANGE = new RegExp(`${AMOUNT.source}\\s?(?:-|–|—|to)\\s?£?\\s?(\\d[\\d,]*(?:\\.\\d{1,2})?)(k)?`, "i");
/** A stated overall figure, which the itemised lines already add up to. */
const TOTAL = /\b(total|overall|altogether|budget)\b/i;

const INCOME = /ticket|sell|sold|entry|sponsor|grant|subsid|contribution|income/i;
/** Whoever pays is named just before "pay". Anyone other than the society itself is paying the society. */
const PAY_SUBJECT = /\b([a-z]+)\s+(?:(?:each|all|will|would|can|should|must|only)\s+)*pay(?:s|ing)?\b/i;
const SELF = /^(we|i|society|committee|club|union|treasurer|to|and|then|also|or|just)$/i;
function isIncome(fragment: string): boolean {
  if (INCOME.test(fragment)) return true;
  const subject = fragment.match(PAY_SUBJECT)?.[1];
  return subject !== undefined && !SELF.test(subject);
}
const PER_HEAD = /\beach\b|per (person|head|member|player|ticket)|\bpp\b|a head/i;
const FILLER = /\b(is|are|was|will be|costs?|costing|of|on|for|at|about|around|roughly|we|our|the|a|an|and|with|by|from|to|quote|invoiced|invoice|supplier|spending|spend|buying|under|each|per person|per head|pay|pays|them|through|union shop|on fixr)\b/gi;

function labelFrom(fragment: string, fallback: string): string {
  const cleaned = fragment
    .replace(new RegExp(AMOUNT.source, "gi"), " ")
    .replace(FILLER, " ")
    .replace(/[^a-zA-Z0-9' -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length < 2) return fallback;
  const label = cleaned.split(" ").slice(0, 5).join(" ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** "Budget of £2000" is the event total; "Venue budget £450" is a line item. */
const isStatedTotal = (context: string): boolean =>
  TOTAL.test(context) && labelFrom(context.replace(new RegExp(TOTAL.source, "gi"), " ").replace(/\b(event|whole|full|our)\b/gi, " "), "") === "";

const EACH_AMOUNT = new RegExp(`${RANGE.source}|${AMOUNT.source}`, "gi");
/** Where the words between two amounts stop describing the first and start describing the second. */
const CONNECTOR = /[(:]|\bwith\b/i;
const QUALIFIER = /^\s*(?:\(\s*(?:each|per \w+|pp|a head)\s*\)|(?:each|per \w+|pp|a head)\b)/i;
/** "Venue £450 including a £100 deposit": the second figure is part of the first. */
const INCLUDED = /\b(?:includ(?:es|ing)|of which)\b/i;

/**
 * One budget line per "£ amount". Income is recognised by wording; everything else is a cost.
 * `statedTotal` is an overall figure given alongside itemised costs, which the lines may not add up to.
 */
function parseBudget(text: string): { items: BudgetItem[]; statedTotal: number | null } {
  const fragments = text.split(/\.(?!\d)|[;\n]|,(?!\d{3})|\b(?:and|plus)\b(?=[^£]*£)/i);
  const items: (BudgetItem & { isTotal: boolean })[] = [];
  let hasTicket = false;
  for (const fragment of fragments) {
    const amounts = [...fragment.matchAll(EACH_AMOUNT)];
    let start = 0;
    amounts.forEach((m, i) => {
      const end = m.index + m[0].length;
      const next = amounts[i + 1];
      const between = next ? fragment.slice(end, next.index) : fragment.slice(end);
      // A qualifier straight after the amount ("each", "(per person)") stays with it, then so does
      // everything up to ":", "(" or "with". The rest describes the next amount.
      const qualifier = between.match(QUALIFIER)?.[0].length ?? 0;
      const connector = between.slice(qualifier).match(CONNECTOR);
      const keep = !next ? between.length : qualifier + (connector ? connector.index! : 0);
      const afterPrevious = i > 0 ? amounts[i - 1].index + amounts[i - 1][0].length : 0;
      const context = fragment.slice(start, end + keep);
      start = end + keep;
      // m[1..4] is a range, m[5..6] a single amount. The upper end decides whether approval is needed.
      const amountGbp = m[1] !== undefined ? Math.max(toNumber(m[1], m[2]), toNumber(m[3], m[4])) : toNumber(m[5], m[6]);
      if (!Number.isFinite(amountGbp) || amountGbp <= 0 || amountGbp > 1_000_000) return;
      if (i > 0 && INCLUDED.test(fragment.slice(afterPrevious, m.index))) return;
      const income = isIncome(context);
      const perHead = PER_HEAD.test(context) || (income && /ticket|pay/i.test(context));
      const isTicket = income && perHead && !hasTicket;
      if (isTicket) hasTicket = true;
      items.push({
        isTotal: !income && isStatedTotal(context),
        kind: income ? "income" : "expense",
        basis: perHead ? "per_head" : "fixed",
        label: isTicket ? (/ticket/i.test(context) ? "Ticket sales" : "Member contribution") : labelFrom(context, income ? "Income" : "Cost"),
        amountGbp,
        isTicket,
      });
    });
  }
  const itemised = items.some((item) => item.kind === "expense" && !item.isTotal);
  const totals = items.filter((item) => item.isTotal).map((item) => item.amountGbp);
  return {
    items: items
      .filter((item) => !(itemised && item.isTotal))
      .map(({ isTotal: _isTotal, ...item }) => item)
      .slice(0, 20),
    statedTotal: itemised && totals.length ? Math.max(...totals) : null,
  };
}

export const findBudgetItems = (text: string): BudgetItem[] => parseBudget(text).items;

const EVENT_NOUN = /\b(ball|formal|social|trip|tour|fixture|tournament|talk|workshop|concert|show|dinner|quiz|hike|screening|bake sale|order|night|party|conference|competition)\b/i;

function findTitle(text: string, mode: InputMode): string {
  if (mode === "chat") {
    const noun = text.match(EVENT_NOUN)?.[1];
    return noun ? `Committee plan: ${noun.toLowerCase()}` : "Event from committee chat";
  }
  const first = text.split(/[.\n]/)[0] ?? "";
  const cut = first.split(/\s+on\s+(?=\w+day\b|\d|{date})|,|\s+for\s+(?=\d)/i)[0].trim();
  let title = (cut || first).replace(/\s+/g, " ").trim();
  if (title.length > 60) title = title.slice(0, 60).replace(/\s+\S*$/, "");
  return title || "Untitled event";
}

const findLocation = (text: string): string => {
  const m = text.match(/\b(?:at|in|to)\s+((?:(?:a|an|the|our)\s+)?(?:[A-Z][\w']+|hotel|hostel|lodge|campus room|usual[\w ]* room|lecture theatre|city centre)(?:\s+(?:[A-Z][\w']+|in|city|centre|hotel|room|campus))*)/);
  return m ? m[1].trim().slice(0, 120) : "";
};

/** Strips "Name:", "[12:01] Name:" and "12/01/2026, 14:03 - Name:" prefixes so chat lines read as plain sentences. */
export const stripSpeakers = (text: string): string =>
  text
    .split("\n")
    .map((line) => line.replace(/^\s*(?:\[[^\]]{1,24}\]\s*|\d{1,2}\/\d{1,2}\/\d{2,4},? \d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]m)? - )?[\w .'-]{1,30}:\s+/i, ""))
    .join("\n");

/** Raw extraction in the same shape a live model is asked for. */
export function heuristicExtract(rawText: string, mode: InputMode, today: string): Record<string, unknown> {
  const text = mode === "chat" ? stripSpeakers(rawText) : rawText;
  const { items: budgetItems, statedTotal } = parseBudget(text);
  const flags = Object.fromEntries(
    (Object.entries(FLAG_PATTERNS) as Array<[FactFlag, RegExp]>).map(([flag, pattern]) => [flag, statedPositively(pattern, text)]),
  ) as Record<FactFlag, boolean>;
  // "Hired coach" is transport, and "usual room" is not a new booking.
  if (/free\b/i.test(text) && !budgetItems.some((i) => i.kind === "income")) flags.isTicketed = false;
  if (flags.isOvernight || flags.isInternational) flags.isOffCampus = true;

  const ticket = budgetItems.find((i) => i.isTicket);
  const summary = text.replace(/\s+/g, " ").trim().slice(0, 280);
  return {
    title: findTitle(text, mode),
    summary: mode === "chat" ? "" : summary,
    location: findLocation(text),
    eventDate: findDate(text, today),
    headcount: findHeadcount(text),
    estimatedSpendGbp: statedTotal,
    ticketPriceGbp: ticket?.amountGbp ?? null,
    ...flags,
    riskItems: [],
    budgetItems,
  };
}
