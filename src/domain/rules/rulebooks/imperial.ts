import type { EventFacts } from "../../event";
import type { Notice, PaymentRoute, Rulebook, RuleOutput, Source } from "../types";

/** Configurable defaults. Change here, bump `version`, and the boundary tests tell you what moved. */
export const IMPERIAL = {
  activityProposalLeadDays: 15,
  /** Inclusive: £500.00 triggers. */
  eventBudgetThresholdGbp: 500,
  eventBudgetBufferDays: 10,
  /** Inclusive: £200.00 triggers. */
  purchaseOrderThresholdGbp: 200,
  roomBookingLeadDays: 5,
} as const;

const EVENTS_TRIPS: Source = {
  title: "ICU: Events & trips",
  url: "https://www.imperialcollegeunion.org/activities/events-trips",
};
const COMMITTEE_PAPER: Source = {
  title: "ICU committee paper 7810",
  url: "https://eactivities.union.ic.ac.uk/upfiles/committeemeetingpaper/7810",
};
const SUMS_TICKETS: Source = {
  title: "ICU: How to sell tickets for your event",
  url: "https://imperialcollegeunion.freshdesk.com/support/solutions/articles/101000549731-how-to-selling-tickets-for-your-event",
};

function rules(f: EventFacts, spendGbp: number): RuleOutput {
  const requirements: RuleOutput["requirements"] = [];
  const notices: Notice[] = [];

  const proposalReasons = [
    f.isOffCampus && "Takes place off campus",
    f.isCompetition && "Competition or fixture",
    f.isOvernight && "Overnight stay",
    f.isInternational && "International travel",
    f.hasExternalSpeaker && "External speaker",
    f.isAdventureActivity && "Adventure sport",
  ].filter((r): r is string => Boolean(r));

  if (proposalReasons.length > 0) {
    requirements.push({
      id: "imperial.activity-proposal",
      title: "Activity Proposal and Risk Assessment",
      action:
        "Submit an Activity Proposal with an event risk assessment. This activity is outside your Core Risk Assessment.",
      system: "eActivities",
      because: proposalReasons,
      leadWorkingDays: IMPERIAL.activityProposalLeadDays,
      confidence: "verified",
      source: COMMITTEE_PAPER,
      defaultOwner: f.isOffCampus || f.isOvernight || f.isInternational ? "trip_officer" : "chair",
    });
    if (f.isOvernight || f.isInternational) {
      notices.push({
        id: "imperial.early-consultation",
        tone: "warning",
        title: "Talk to the Union early",
        body: "Overnight and international trips need early consultation with the Union. Treat 15 working days as the minimum, not the target.",
        confidence: "verified",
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
      leadWorkingDays: IMPERIAL.eventBudgetBufferDays,
      leadConfidence: "policy-check",
      confidence: "verified",
      source: EVENTS_TRIPS,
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
      action: "Request the room. Ad-hoc bookings are not guaranteed at short notice.",
      system: "Union room bookings",
      because: ["Needs a campus room booking"],
      leadWorkingDays: IMPERIAL.roomBookingLeadDays,
      confidence: "policy-check",
      source: null,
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
      body: "Students should not sign contracts on behalf of the Union. Send the contract to the Union to review and sign.",
      confidence: "policy-check",
      source: null,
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
      source: EVENTS_TRIPS,
    };
  }
  return {
    id: "imperial.expense-claim",
    label: "Expense claim",
    rationale: `Spend is under £${IMPERIAL.purchaseOrderThresholdGbp} with no supplier invoice, so a member can pay and claim it back.`,
    warnings: ["Each claim needs proof of purchase and a mobile-banking screenshot of the transaction."],
    source: EVENTS_TRIPS,
  };
}

export const imperialRulebook: Rulebook = {
  id: "imperial",
  name: "Imperial College Union",
  university: "Imperial College London",
  shortName: "Imperial",
  version: "2026.1",
  academicYear: "2026/27",
  bodies: [{ id: "icu", name: "Imperial College Union", shortName: "ICU" }],
  calendar: {
    // Policy-check: College closure dates change yearly. Review each summer.
    closures: [
      { from: "2026-12-24", to: "2027-01-01", label: "College winter closure" },
      { from: "2027-12-24", to: "2028-01-03", label: "College winter closure" },
      { from: "2028-12-22", to: "2029-01-01", label: "College winter closure" },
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
