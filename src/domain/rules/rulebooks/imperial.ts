import type { CalendarLead } from "../../calendar/working-days";
import type { EventFacts } from "../../event";
import { cutoffFor, updateClosures, updateCutoffs, type UpdateCutoff } from "../../union-updates";
import type { Notice, PaymentRoute, Rulebook, RuleOutput, Source } from "../types";

/** Configurable defaults. Change here, bump `version`, and the boundary tests tell you what moved. */
export const IMPERIAL = {
  /** Published submission timeframes for an Activity Proposal. The longest that applies wins. */
  proposalLead: {
    other: { count: 3, unit: "weeks" },
    externalSpeaker: { count: 6, unit: "weeks" },
    ukTrip: { count: 1, unit: "months" },
    internationalTrip: { count: 2, unit: "months" },
    largeEvent: { count: 2, unit: "months" },
  },
  /** Inclusive: 100 attendees is a large event. */
  largeEventHeadcount: 100,
  /** Dated cut-offs the Union publishes each year. Review every summer. */
  proposalCutoffs: [{ from: "2026-12-19", to: "2027-01-31", dueBy: "2026-11-13", label: "winter break and January activities" }],
  /** Inclusive: £500.00 triggers. */
  eventBudgetThresholdGbp: 500,
  /** Above this the Activities Team joins the approval chain. */
  eventBudgetStaffApprovalAboveGbp: 1000,
  /** Each approver may take up to this long. */
  eventBudgetDaysPerApprover: 10,
  /** Inclusive: £200.00 triggers. */
  purchaseOrderThresholdGbp: 200,
  roomBookingLeadDays: 5,
} as const satisfies Record<string, unknown> & { proposalLead: Record<string, CalendarLead> };

/** The cut-offs above plus any the Union has announced since, from approved newsletter updates. */
export const imperialProposalCutoffs = (): UpdateCutoff[] => [...IMPERIAL.proposalCutoffs, ...updateCutoffs("imperial.activity-proposal")];

const EVENTS_TRIPS: Source = {
  title: "ICU: Events & trips",
  url: "https://www.imperialcollegeunion.org/activities/events-trips",
};
const SPEAKERS: Source = {
  title: "ICU knowledge base: Speaker events process",
  url: "https://imperialcollegeunion.freshdesk.com/support/solutions/articles/101000532647-speaker-events-process",
};
const EVENT_BUDGETS: Source = {
  title: "ICU knowledge base: Event budgets (& FAQ)",
  url: "https://imperialcollegeunion.freshdesk.com/support/solutions/articles/101000590033-event-budgets-faq-",
};
const CLAIMS: Source = {
  title: "eActivities training: Claims",
  url: "https://eactivities.union.ic.ac.uk/training/articles/365",
};
const PURCHASE_ORDERS: Source = {
  title: "eActivities training: Purchase Orders",
  url: "https://eactivities.union.ic.ac.uk/training/articles/363",
};
const ROOM_BOOKING: Source = {
  title: "ICU knowledge base: How to submit a room booking request",
  url: "https://imperialcollegeunion.freshdesk.com/support/solutions/articles/101000532135-how-to-submit-a-room-booking-request",
};
const SUPPLIERS: Source = {
  title: "ICU knowledge base: Working with suppliers",
  url: "https://imperialcollegeunion.freshdesk.com/support/solutions/articles/101000591320-working-with-suppliers",
};
const SUMS_TICKETS: Source = {
  title: "ICU knowledge base: Selling tickets for your event",
  url: "https://imperialcollegeunion.freshdesk.com/support/solutions/articles/101000549731-how-to-selling-tickets-for-your-event",
};

const leadDays = (l: CalendarLead): number => l.count * (l.unit === "weeks" ? 7 : 30);
const leadText = (l: CalendarLead): string => `${l.count} ${l.count === 1 ? l.unit.slice(0, -1) : l.unit}`;

/** The published timeframe for this activity: the longest category that applies. */
export function proposalLead(f: EventFacts): { lead: CalendarLead; category: string; source: Source } {
  const L = IMPERIAL.proposalLead;
  type Tier = { lead: CalendarLead; category: string; source: Source };
  const candidates: Array<Tier | false> = [
    f.isInternational && { lead: L.internationalTrip, category: "international trip", source: EVENTS_TRIPS },
    f.headcount >= IMPERIAL.largeEventHeadcount && { lead: L.largeEvent, category: "large event (100+ attendees)", source: EVENTS_TRIPS },
    f.hasExternalSpeaker && { lead: L.externalSpeaker, category: "external speaker event", source: SPEAKERS },
    f.isOvernight && { lead: L.ukTrip, category: "UK trip", source: EVENTS_TRIPS },
    { lead: L.other, category: "other activity", source: EVENTS_TRIPS },
  ];
  return candidates.filter((c): c is Tier => c !== false).reduce((max, c) => (leadDays(c.lead) > leadDays(max.lead) ? c : max));
}

function rules(f: EventFacts, spendGbp: number): RuleOutput {
  const requirements: RuleOutput["requirements"] = [];
  const notices: Notice[] = [];

  const proposalReasons = [
    f.isOffCampus && "Takes place off campus",
    f.isCompetition && "Competition or fixture",
    f.isOvernight && "Overnight stay",
    f.isInternational && "International travel",
    f.hasExternalSpeaker && "External speaker",
    f.isLargePerformance && "Performance or show",
    f.isAdventureActivity && "Adventure sport",
    f.headcount >= IMPERIAL.largeEventHeadcount && `${IMPERIAL.largeEventHeadcount} or more attendees`,
    // Supplier contracts are reviewed and signed through the Activity Proposal process.
    f.hasContractOrSponsorship && "Contract to be signed by the Union",
  ].filter((r): r is string => Boolean(r));

  if (proposalReasons.length > 0) {
    const { lead, category, source } = proposalLead(f);
    const cutoff = f.eventDate === null ? undefined : cutoffFor(imperialProposalCutoffs(), f.eventDate);
    requirements.push({
      id: "imperial.activity-proposal",
      title: "Activity Proposal and Risk Assessment",
      action:
        `Submit an Activity Proposal with a risk assessment at least ${leadText(lead)} before the event (the Union's timeframe for: ${category}). ` +
        (cutoff ? `Proposals for ${cutoff.label} have a fixed cut-off. ` : "") +
        "Do not advertise, book or pay for anything until it is approved.",
      system: "Activity Proposal form",
      because: proposalReasons,
      leadWorkingDays: null,
      leadCalendar: lead,
      ...(cutoff ? { dueBy: cutoff.dueBy } : {}),
      confidence: "verified",
      source,
      defaultOwner: f.isOffCampus || f.isOvernight || f.isInternational ? "trip_officer" : "chair",
    });
    // The facts do not record the venue, so the month for a Union venue is a prompt, not a deadline.
    if (!f.isOffCampus && leadDays(lead) < leadDays(IMPERIAL.proposalLead.ukTrip)) {
      notices.push({
        id: "imperial.union-venue-check",
        tone: "info",
        title: "Is this in a Union venue?",
        body: `The Union asks for 1 month's notice for an event in a Union venue such as the Concert Hall or a bar, not ${leadText(lead)}. If it is, submit the proposal a month ahead.`,
        confidence: "policy-check",
        source: EVENTS_TRIPS,
      });
    }
    if (f.isOffCampus && !f.isOvernight && lead === IMPERIAL.proposalLead.other) {
      notices.push({
        id: "imperial.trip-check",
        tone: "info",
        title: "Is this a trip?",
        body: "The Union asks for 1 month's notice for any trip within the UK, and 3 weeks for other off-campus activities. If members travel together, treat it as a trip.",
        confidence: "policy-check",
        source: EVENTS_TRIPS,
      });
    }
  }

  const budgetReasons = [
    spendGbp >= IMPERIAL.eventBudgetThresholdGbp && `Spend is £${IMPERIAL.eventBudgetThresholdGbp} or more`,
    f.isTicketed && "Sells tickets",
    f.sellsMerch && "Sells merchandise",
  ].filter((r): r is string => Boolean(r));

  if (budgetReasons.length > 0) {
    requirements.push({
      id: "imperial.event-budget",
      title: "Event Budget",
      action: "Submit an Event Budget and wait for approval before committing any money.",
      system: "eActivities",
      because: budgetReasons,
      // Chair or treasurer signs off first (in your hands); each approver after that may take 10 working days.
      leadWorkingDays:
        IMPERIAL.eventBudgetDaysPerApprover * (spendGbp > IMPERIAL.eventBudgetStaffApprovalAboveGbp ? 2 : 1),
      leadConfidence: "policy-check",
      confidence: "verified",
      source: EVENT_BUDGETS,
      defaultOwner: "treasurer",
    });
  }

  if (f.isTicketed || f.sellsMerch) {
    notices.push({
      id: "imperial.sums",
      tone: "info",
      title: "Sell through the SUMS Student Group Shop",
      body: "Tickets and merchandise go on sale through the Union shop (SUMS), so income lands in your society account.",
      confidence: "verified",
      source: SUMS_TICKETS,
    });
  }
  if (f.usesExternalTicketing) {
    notices.push({
      id: "imperial.external-ticketing",
      tone: "warning",
      title: "Outside ticketing needs Union permission",
      body: "External ticketing platforms need express permission from the Union. Without it, sell through SUMS.",
      confidence: "verified",
      source: SUMS_TICKETS,
    });
  }

  if (f.needsRoomBooking) {
    requirements.push({
      id: "imperial.room-booking",
      title: "Room booking",
      action: "Request the room. Ad-hoc booking requests must be in at least 5 working days ahead.",
      system: "eActivities room bookings",
      because: ["Needs a campus room booking"],
      leadWorkingDays: IMPERIAL.roomBookingLeadDays,
      confidence: "verified",
      source: ROOM_BOOKING,
      defaultOwner: "secretary",
    });
  }

  if (f.hasExternalCoach) {
    requirements.push({
      id: "imperial.external-coach",
      title: "External coach checks",
      action: "Have the coach's DBS status and governing-body licence verified before the first session.",
      system: "Union activities team",
      because: ["External coach or instructor"],
      leadWorkingDays: null,
      confidence: "policy-check",
      source: null,
      defaultOwner: "chair",
    });
  }

  if (f.hasContractOrSponsorship || f.hasSupplierInvoice) {
    notices.push({
      id: "imperial.contracts",
      tone: "warning",
      title: "Do not sign supplier contracts yourself",
      body: "Do not sign contracts on behalf of your group or the Union. Upload the contract with your Activity Proposal so Union staff review and sign it.",
      confidence: "verified",
      source: SUPPLIERS,
    });
  }

  return { requirements, notices, payment: paymentRoute(f, spendGbp) };
}

function paymentRoute(f: EventFacts, spendGbp: number): PaymentRoute {
  const overThreshold = spendGbp >= IMPERIAL.purchaseOrderThresholdGbp;
  if (overThreshold || f.hasSupplierInvoice) {
    return {
      id: "imperial.purchase-order",
      label: "Purchase Order or Union credit card",
      rationale: [
        overThreshold && `Spend is £${IMPERIAL.purchaseOrderThresholdGbp} or more`,
        f.hasSupplierInvoice && "a supplier will invoice you",
      ]
        .filter(Boolean)
        .join(" and ")
        .concat(". Pay through the Union so no committee member is out of pocket."),
      warnings: ["Avoid personal expense claims for this amount."],
      source: PURCHASE_ORDERS,
    };
  }
  return {
    id: "imperial.expense-claim",
    label: "Expense claim",
    rationale: `Spend is under £${IMPERIAL.purchaseOrderThresholdGbp} with no supplier invoice, so a member can pay and claim it back.`,
    warnings: ["Each claim needs proof of purchase and a mobile-banking screenshot of the transaction."],
    source: CLAIMS,
  };
}

export const imperialRulebook: Rulebook = {
  id: "imperial",
  name: "Imperial College Union",
  university: "Imperial College London",
  shortName: "Imperial",
  version: "2026.2",
  academicYear: "2026/27",
  bodies: [{ id: "icu", name: "Imperial College Union", shortName: "ICU" }],
  calendar: {
    // Policy-check: College closure dates change yearly. Review each summer.
    closures: [
      { from: "2026-12-24", to: "2027-01-01", label: "College winter closure" },
      { from: "2027-12-24", to: "2028-01-03", label: "College winter closure" },
      { from: "2028-12-22", to: "2029-01-01", label: "College winter closure" },
      // Closures the Union announces during the year, once approved.
      ...updateClosures("imperial"),
    ],
  },
  systems: ["eActivities", "SUMS"],
  presets: [
    {
      id: "imperial-bucs-away",
      label: "BUCS overnight away trip with coach",
      trigger: "high",
      bodyId: "icu",
      daysAhead: 45,
      text: "Hockey club BUCS away fixture at Nottingham on {date}. 22 players travelling by hired coach with our external coach, staying one night in a hostel. Coach hire is £780 invoiced by the supplier, hostel £620, match fees £120. Players pay £35 each.",
    },
    {
      id: "imperial-fleece-order",
      label: "Custom fleece order via SUMS",
      trigger: "low",
      bodyId: "icu",
      daysAhead: 30,
      text: "Baking Society wants to order 40 custom embroidered fleeces to sell to members at £28 each through the Union shop, ready to hand out on {date} at our weekly meet-up. Supplier quote is £880 on invoice.",
    },
    {
      id: "imperial-board-games",
      label: "Small campus social",
      trigger: "low",
      bodyId: "icu",
      daysAhead: 21,
      text: "Board Games Society free social on {date} in our usual regular room, about 30 members. Buying £60 of snacks from the supermarket.",
    },
  ],
  rules,
};
