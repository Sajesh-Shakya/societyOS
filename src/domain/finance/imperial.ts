import { addDays, isIsoDate, isWorkingDay, NO_CLOSURES, type WorkingCalendar } from "../calendar/working-days";
import { roundGbp } from "../money";
import { SRC } from "../processes/imperial/sources";
import type { Confidence, Source } from "../rules/types";

/**
 * Imperial College Union's published finance rules, as constants and pure functions.
 * Every amount and day count below comes from the Union's knowledge base or eActivities training.
 * Where those two disagree, the stricter figure is used and the result is marked `policy-check`.
 */
export const IMPERIAL_FINANCE = {
  /** Claims and purchase orders below this are not processed. */
  minimumPaymentGbp: 5,
  /** The Union asks groups to avoid claims above this where another route exists. */
  claimAvoidAboveGbp: 50,
  /** eActivities training: from here a purchase order or credit card should be used. */
  claimStrictLimitGbp: 200,
  /** Knowledge base: claims are not for amounts above this; a VAT invoice is needed from here. */
  claimHardLimitGbp: 250,
  maxReceiptsPerClaim: 10,
  /** Each approver in the chain may take this many working days. */
  approverWorkingDays: 10,
  /** Claims left on hold are cancelled after this many days. */
  onHoldCancelDays: 30,
  /** Pay run: approved by Wednesday 12:00, paid Thursday, clears the Monday after. */
  payRun: { cutoffWeekday: 3, cutoffMinutes: 12 * 60 },
  /** Union credit card payments are made in person at this weekly drop-in. */
  cardDropIn: { weekday: 1, hours: "2pm to 4pm" },
  invoiceChaseDays: 30,
  invoiceEscalateDays: 60,
  invoiceAddress: "Imperial College Union, Beit Quadrangle, Prince Consort Road, London SW7 2BB",
} as const;

export type RouteId = "none" | "claim" | "purchase-order" | "credit-card";

export interface PaymentRouteInput {
  amountGbp: number;
  /** The supplier will send an invoice that can be addressed to the Union. */
  supplierInvoices: boolean;
}

export interface PaymentRouteResult {
  route: RouteId;
  /** The tracked process for this route, if there is one. */
  processId: string | null;
  label: string;
  why: string;
  warnings: string[];
  confidence: Confidence;
  sources: Source[];
}

/** Pure: how a cost should be paid. Thresholds are inclusive where the Union's wording is "or more". */
export function paymentRoute({ amountGbp, supplierInvoices }: PaymentRouteInput): PaymentRouteResult {
  const F = IMPERIAL_FINANCE;
  if (!Number.isFinite(amountGbp) || amountGbp < 0) throw new RangeError(`amountGbp must be zero or more: ${amountGbp}`);
  if (amountGbp < F.minimumPaymentGbp) {
    return {
      route: "none",
      processId: null,
      label: "Too small to process",
      why: `The Union does not process claims or purchase orders under £${F.minimumPaymentGbp}.`,
      warnings: [],
      confidence: "verified",
      sources: [SRC.claims],
    };
  }
  if (supplierInvoices) {
    return {
      route: "purchase-order",
      processId: "imperial.purchase-order",
      label: "Purchase order",
      why: "The supplier can invoice the Union, so the Union pays them directly and no member is out of pocket.",
      warnings: [
        "Raise the purchase order before the supplier starts work: no purchase order, no payment.",
        `The invoice must be addressed to ${F.invoiceAddress}.`,
      ],
      confidence: "verified",
      sources: [SRC.purchaseOrders],
    };
  }
  if (amountGbp >= F.claimStrictLimitGbp) {
    const disputed = amountGbp < F.claimHardLimitGbp;
    return {
      route: "credit-card",
      processId: "imperial.credit-card",
      label: "Union credit card",
      why: disputed
        ? `There is no invoice, and eActivities training says costs of £${F.claimStrictLimitGbp} or more should not be claimed back. The knowledge base draws the line at £${F.claimHardLimitGbp}, so check with the Union before using a claim instead.`
        : `There is no invoice and the cost is £${F.claimHardLimitGbp} or more, which is too much for a member to pay and claim back.`,
      warnings: [
        "A credit card request needs an approved budget, and a basket screenshot or quote.",
        "Card payments are made at the Monday 2pm to 4pm drop-in. Upload the receipt afterwards.",
        ...(amountGbp >= F.claimHardLimitGbp ? [`From £${F.claimHardLimitGbp} the receipt must be a VAT invoice.`] : []),
      ],
      confidence: disputed ? "policy-check" : "verified",
      sources: [SRC.creditCard, SRC.claims],
    };
  }
  return {
    route: "claim",
    processId: "imperial.claim",
    label: "Expense claim",
    why: "A small one-off cost with no invoice: a member pays and claims it back.",
    warnings: [
      ...(amountGbp > F.claimAvoidAboveGbp ? [`The Union asks groups to avoid claims over £${F.claimAvoidAboveGbp} where a purchase order or credit card would work.`] : []),
      "Cash prizes and alcohol bought to stock a bar cannot be claimed back.",
    ],
    confidence: "verified",
    sources: [SRC.claims],
  };
}

export interface Approver {
  role: string;
  /** Lowest amount, exclusive, at which this approver joins the chain. */
  aboveGbp: number;
}

const APPROVERS: readonly Approver[] = [
  { role: "Chair or Treasurer", aboveGbp: -1 },
  { role: "Management Group Chair (the Activities Team if your group has no Management Group)", aboveGbp: 50 },
  { role: "Activities Team", aboveGbp: 1000 },
  { role: "Director of Finance", aboveGbp: 10_000 },
  { role: "Board of Trustees", aboveGbp: 50_000 },
];

export interface ApprovalChain {
  approvers: string[];
  /** Worst case in working days: every approver after the group's own taking the full time allowed. */
  worstCaseWorkingDays: number;
  /** The Union's two sources name the senior approvers differently above £10,000. */
  confidence: Confidence;
}

/** Pure: who has to approve spending of this size. Each band starts one penny above its limit. */
export function approvalChain(amountGbp: number): ApprovalChain {
  if (!Number.isFinite(amountGbp) || amountGbp < 0) throw new RangeError(`amountGbp must be zero or more: ${amountGbp}`);
  const approvers = APPROVERS.filter((a) => amountGbp > a.aboveGbp).map((a) => a.role);
  return {
    approvers,
    worstCaseWorkingDays: (approvers.length - 1) * IMPERIAL_FINANCE.approverWorkingDays,
    confidence: amountGbp > 10_000 ? "policy-check" : "verified",
  };
}

export interface ClaimEvidenceInput {
  amountGbp: number;
  foreignCurrency: boolean;
  receiptCount: number;
}

export interface EvidenceItem {
  id: string;
  text: string;
}

/** Pure: what a claim has to carry to be paid, and what would get it sent back. */
export function claimEvidence({ amountGbp, foreignCurrency, receiptCount }: ClaimEvidenceInput): { needed: EvidenceItem[]; blockers: string[] } {
  const F = IMPERIAL_FINANCE;
  const needed: EvidenceItem[] = [
    amountGbp >= F.claimHardLimitGbp
      ? { id: "vat-invoice", text: `A VAT invoice addressed to ${F.invoiceAddress}.` }
      : { id: "receipt", text: "An itemised till receipt or order confirmation for each purchase." },
    { id: "bank-proof", text: "A mobile-banking screenshot showing the payment leaving the claimant's account." },
    { id: "bank-details", text: "The claimant's bank details registered in eActivities before the claim is raised." },
  ];
  if (foreignCurrency) needed.push({ id: "exchange-rate", text: "Evidence of the exchange rate actually charged, such as the card statement line." });
  const blockers: string[] = [];
  if (amountGbp < F.minimumPaymentGbp) blockers.push(`Claims under £${F.minimumPaymentGbp} are not paid.`);
  if (amountGbp > F.claimHardLimitGbp) blockers.push(`Claims are not for amounts over £${F.claimHardLimitGbp}: use a purchase order or the Union credit card.`);
  if (receiptCount > F.maxReceiptsPerClaim) blockers.push(`A claim can carry at most ${F.maxReceiptsPerClaim} receipts: split it.`);
  return { needed, blockers };
}

export interface PayRun {
  /** The Wednesday whose 12:00 cut-off the payment will make. */
  cutoff: string;
  /** The Thursday it is paid. */
  paid: string;
  /** The Monday it should reach the account. */
  clears: string;
}

const weekday = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();

/**
 * Pure: the pay run a payment catches if everything is approved at this London date and time.
 * `minutes` is minutes after midnight. Bank holidays can move a run; the Union announces those.
 */
export function payRun(dateIso: string, minutes: number): PayRun {
  if (!isIsoDate(dateIso)) throw new RangeError(`Invalid ISO date: ${dateIso}`);
  if (!Number.isInteger(minutes) || minutes < 0 || minutes >= 24 * 60) throw new RangeError(`minutes must be within a day: ${minutes}`);
  const { cutoffWeekday, cutoffMinutes } = IMPERIAL_FINANCE.payRun;
  let ahead = (cutoffWeekday - weekday(dateIso) + 7) % 7;
  // On the Wednesday itself the cut-off is noon: 12:00 exactly is still in time.
  if (ahead === 0 && minutes > cutoffMinutes) ahead = 7;
  const cutoff = addDays(dateIso, ahead);
  return { cutoff, paid: addDays(cutoff, 1), clears: addDays(cutoff, 5) };
}

/** Pure: whether the Union is shut on any day of this run, so that its dates are likely to move. */
export const payRunMayMove = (run: PayRun, cal: WorkingCalendar = NO_CLOSURES): boolean =>
  [run.cutoff, run.paid, run.clears].some((d) => !isWorkingDay(d, cal));

export const PAY_RUN_MAY_MOVE = "The Union is closed or there is a bank holiday in that run, so its dates may move: check the Union's announcement.";

export const VAT_CODES = {
  S1: { rate: 0.2, label: "S1: standard rate, 20%", use: "Sponsorship and most sales to UK customers." },
  SN: { rate: 0, label: "SN: outside the scope of UK VAT", use: "Sponsorship from an organisation outside the UK. One Union guide says S0 instead, also 0%: confirm the code with the Union." },
  SE: { rate: 0, label: "SE: exempt", use: "Core sports activity." },
  ST: { rate: 0, label: "ST: trips and tours, 0%", use: "Trips and tours." },
} as const;
export type VatCode = keyof typeof VAT_CODES;

/** The VAT code for a sponsorship invoice: all UK sponsorship carries 20%. */
export const sponsorshipVatCode = (sponsorInUk: boolean): VatCode => (sponsorInUk ? "S1" : "SN");

/** Pure: VAT and total for a net amount, to the penny. */
export function withVat(netGbp: number, code: VatCode): { net: number; vat: number; total: number } {
  if (!Number.isFinite(netGbp) || netGbp < 0) throw new RangeError(`netGbp must be zero or more: ${netGbp}`);
  const vat = roundGbp(netGbp * VAT_CODES[code].rate);
  return { net: roundGbp(netGbp), vat, total: roundGbp(netGbp + vat) };
}

export type InvoiceChaseStage = "waiting" | "chase-customer" | "tell-finance";

export interface InvoiceChase {
  stage: InvoiceChaseStage;
  chaseOn: string;
  escalateOn: string;
  next: string;
}

/** Pure: where an unpaid sales invoice stands. Chase the customer at 30 days, tell Union Finance at 60. */
export function invoiceChase(sentOn: string, todayIso: string): InvoiceChase {
  if (!isIsoDate(sentOn) || !isIsoDate(todayIso)) throw new RangeError("Invalid ISO date");
  const chaseOn = addDays(sentOn, IMPERIAL_FINANCE.invoiceChaseDays);
  const escalateOn = addDays(sentOn, IMPERIAL_FINANCE.invoiceEscalateDays);
  if (todayIso >= escalateOn) {
    return { stage: "tell-finance", chaseOn, escalateOn, next: `Unpaid ${IMPERIAL_FINANCE.invoiceEscalateDays} days after it was sent. Tell Union Finance.` };
  }
  if (todayIso >= chaseOn) {
    return { stage: "chase-customer", chaseOn, escalateOn, next: `Unpaid ${IMPERIAL_FINANCE.invoiceChaseDays} days after it was sent. Chase the customer, and tell Union Finance if it is still unpaid on ${escalateOn}.` };
  }
  return { stage: "waiting", chaseOn, escalateOn, next: `Chase the customer if it is still unpaid on ${chaseOn}.` };
}

export interface MoneyNote {
  heading: string;
  text: string;
}

/**
 * Pure: the money-specific line for a tracked request, on top of its usual tracking.
 * A request records when it went to the Union, not when a customer was invoiced or what time it is,
 * so the note never states a date that depends on either.
 */
export function moneyNote(
  processId: string,
  request: { status: string },
  todayIso: string,
  cal: WorkingCalendar = NO_CLOSURES,
): MoneyNote | null {
  if (!isIsoDate(todayIso)) throw new RangeError(`Invalid ISO date: ${todayIso}`);
  const F = IMPERIAL_FINANCE;
  if (["rejected", "closed"].includes(request.status)) return null;
  if (processId === "imperial.sales-invoice") {
    // The chase clock starts when the treasurer sends the approved invoice on, which is not recorded here.
    if (request.status !== "approved") return null;
    return {
      heading: "If the customer has not paid",
      text: `Count from the day you sent the approved invoice to the customer: chase them after ${F.invoiceChaseDays} days and tell Union Finance after ${F.invoiceEscalateDays}.`,
    };
  }
  if (processId === "imperial.credit-card") {
    const dropIn = `Once the request is approved, the payment is made with the Activities Team at the Monday ${F.cardDropIn.hours} drop-in.`;
    // The drop-in only runs when the Union is open: skip bank holidays and closures.
    const mondays: string[] = [];
    let day = addDays(todayIso, (F.cardDropIn.weekday - weekday(todayIso) + 7) % 7);
    for (let tries = 0; mondays.length < 2 && tries < 12; tries += 1, day = addDays(day, 7)) {
      if (isWorkingDay(day, cal)) mondays.push(day);
    }
    const [first, second] = mondays;
    if (!first) return { heading: "Paying by Union credit card", text: `${dropIn} Check with the Union when it next runs.` };
    return {
      heading: "Paying by Union credit card",
      text:
        first === todayIso
          ? `${dropIn} That is today until 4pm${second ? `; after that the next one is ${second}` : ""}.`
          : `${dropIn} The next one is ${first}.`,
    };
  }
  if (processId === "imperial.claim" || processId === "imperial.purchase-order") {
    const ready =
      processId === "imperial.claim"
        ? "A claim that is fully approved"
        : "A purchase order that is approved, with a valid invoice uploaded and the goods receipted,";
    const run = payRun(todayIso, 0);
    const moves = (...runs: PayRun[]) => (runs.some((r) => payRunMayMove(r, cal)) ? ` ${PAY_RUN_MAY_MOVE}` : "");
    if (run.cutoff !== todayIso) {
      return { heading: "Next pay run", text: `${ready} by 12:00 midday ${run.cutoff} is paid on ${run.paid} and should reach the account by ${run.clears}.${moves(run)}` };
    }
    // On a Wednesday the time of day decides, which a date alone cannot tell: give both runs.
    const later = payRun(todayIso, F.payRun.cutoffMinutes + 1);
    return {
      heading: "Next pay run",
      text: `${ready} by 12:00 midday today is paid on ${run.paid} and should reach the account by ${run.clears}. After midday it waits for the run paid on ${later.paid}.${moves(run, later)}`,
    };
  }
  return null;
}
