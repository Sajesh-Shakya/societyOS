import type { EventFacts } from "../../event";
import type { Confidence, Notice, Rulebook, RuleOutput, Source } from "../types";

export const EXETER = {
  overnightLeadDays: 20,
  speakerOrPerformanceLeadDays: 15,
  largeOrAdventureLeadDays: 10,
  /** Strict: 150 attendees does not trigger, 151 does. */
  largeEventHeadcount: 150,
  /** Strict: £500.00 does not trigger, £500.01 does. */
  eventBudgetThresholdGbp: 500,
  /** Strict: the Guild recommends another payment method for expenses over £100. */
  expenseClaimAdvisedMaxGbp: 100,
} as const;

export const EXETER_GUILD = "guild";
export const EXETER_AU = "au";

const ARTICLE_222: Source = {
  title: "Guild: Individual Event Risk Assessment process",
  url: "https://my.exeterguild.com/articles/222-individual-event-risk-assessment-process-trips-speakers-large-scale-performances-and-150-attendees",
};
const ARTICLE_33: Source = {
  title: "Guild: Annual Risk Assessment process",
  url: "https://my.exeterguild.com/articles/33-annual-risk-assessment-process",
};
const PRIVACY: Source = {
  title: "Guild: Student privacy statement",
  url: "https://www.exeterguild.com/policies/student-privacy-statement",
};
const DEADLINES: Source = {
  title: "Guild: Event submission deadlines",
  url: "https://my.exeterguild.com/articles/23",
};
const SPONSORSHIP: Source = {
  title: "Guild: Guide to sponsorship",
  url: "https://my.exeterguild.com/articles/50",
};
const EXPENSES: Source = {
  title: "Guild: Expense reimbursement process",
  url: "https://my.exeterguild.com/articles/226",
};
const INVOICES: Source = {
  title: "Guild: Paying a company, organisation or individual",
  url: "https://my.exeterguild.com/articles/53",
};
const AU_CLUBS: Source = {
  title: "University of Exeter: Athletic Union clubs",
  url: "https://sport.exeter.ac.uk/studentsport/clubs/",
};

interface Tier {
  days: number;
  reasons: string[];
}

/** Highest matching lead time wins. Returns null when the Annual RA is expected to cover the event. */
export function individualRaTier(f: EventFacts): Tier | null {
  const tiers: Tier[] = [
    {
      days: EXETER.overnightLeadDays,
      reasons: [
        f.isOvernight && f.isOffCampus && "Overnight trip outside Exeter",
        f.isInternational && "International trip",
      ].filter((r): r is string => Boolean(r)),
    },
    {
      days: EXETER.speakerOrPerformanceLeadDays,
      reasons: [
        f.hasExternalSpeaker && "External speaker",
        f.isLargePerformance && "Large-scale performance",
      ].filter((r): r is string => Boolean(r)),
    },
    {
      days: EXETER.largeOrAdventureLeadDays,
      reasons: [
        f.headcount > EXETER.largeEventHeadcount && `More than ${EXETER.largeEventHeadcount} attendees`,
        f.isAdventureActivity && "Adventure activity",
      ].filter((r): r is string => Boolean(r)),
    },
  ];
  return tiers.find((t) => t.reasons.length > 0) ?? null;
}

function rules(f: EventFacts, spendGbp: number): RuleOutput {
  const isAu = f.bodyId === EXETER_AU;
  // Guild rules are the best available starting point for AU clubs, but none are confirmed for the AU.
  const verified: Confidence = isAu ? "policy-check" : "verified";
  const requirements: RuleOutput["requirements"] = [];
  const notices: Notice[] = [];

  if (isAu) {
    notices.push({
      id: "exeter.au",
      tone: "warning",
      title: "Athletic Union club: confirm every deadline",
      body: "Sports clubs sit under the Exeter Athletic Union, not the Students' Guild. The deadlines below follow Guild rules as a starting point. Check AU procedures and dates with the AU office before relying on them.",
      confidence: "verified",
      source: AU_CLUBS,
    });
  }

  const tier = individualRaTier(f);
  if (tier) {
    const needsRoster = tier.days === EXETER.overnightLeadDays;
    requirements.push({
      id: "exeter.events-training",
      title: "Guild Events Training",
      action: "The officer submitting the risk assessment must complete Guild Events Training first.",
      system: "my.exeterguild.com",
      because: ["An Individual Event Risk Assessment is needed"],
      leadWorkingDays: tier.days,
      confidence: verified,
      source: ARTICLE_222,
      defaultOwner: "chair",
    });
    requirements.push({
      id: "exeter.individual-ra",
      title: "Individual Event Risk Assessment",
      action: `Submit through the Individual Event RA portal (separate from the Annual RA). Emailed risk assessments are not reviewed.${
        needsRoster ? " Include the emergency contact roster." : ""
      }`,
      system: "my.exeterguild.com",
      because: tier.reasons,
      leadWorkingDays: tier.days,
      confidence: verified,
      source: ARTICLE_222,
      defaultOwner: needsRoster ? "trip_officer" : "chair",
    });
    notices.push({
      id: "exeter.ra-sharing",
      tone: "info",
      title: "Risk assessments can be shared outside the Guild",
      body: "Submitted risk assessments may be shared with University Estate Patrol, healthcare services or the police. Keep personal details to what the form asks for.",
      confidence: "verified",
      source: PRIVACY,
    });
    if (needsRoster) {
      notices.push({
        id: "exeter.roster",
        tone: "info",
        title: "Keep the emergency contact roster out of Society OS",
        body: "The roster holds personal data. Upload it only to the Guild portal; do not paste it here.",
        confidence: "verified",
        source: PRIVACY,
      });
    }
  } else if (f.introducesNewHazards) {
    requirements.push({
      id: "exeter.new-hazards",
      title: "Risk assessment for new hazards",
      action:
        "This event adds hazards your Annual Risk Assessment does not cover. Ask the Activities Team whether to update the Annual RA or file an Individual Event RA.",
      system: "my.exeterguild.com",
      because: ["Hazards not in the annual risk assessment"],
      leadWorkingDays: null,
      confidence: "policy-check",
      source: ARTICLE_33,
      defaultOwner: "chair",
    });
  } else {
    notices.push({
      id: "exeter.annual-ra",
      tone: "info",
      title: "Likely covered by your Annual Risk Assessment",
      body: "Nothing here calls for an Individual Event RA. Check that your society's Annual RA is approved and covers this activity.",
      confidence: verified,
      source: ARTICLE_33,
    });
  }

  if (spendGbp > EXETER.eventBudgetThresholdGbp) {
    const upfrontReasons = [
      f.isLargePerformance && "Large-scale performance",
      f.isInternational && "Trip abroad",
    ].filter((r): r is string => Boolean(r));
    const upfront = upfrontReasons.length > 0;
    requirements.push({
      id: "exeter.event-budget",
      title: upfront ? "Event Budget (submit upfront)" : "Event Budget (keep on file)",
      action: upfront
        ? "Prepare an Event Budget and submit it to the Guild before the event."
        : "Prepare an Event Budget and keep it in your club records. The Guild can ask for it at audit.",
      system: upfront ? "my.exeterguild.com" : "Club records",
      because: [`Spend is over £${EXETER.eventBudgetThresholdGbp}`, ...upfrontReasons],
      leadWorkingDays: upfront && tier ? tier.days : null,
      leadConfidence: "policy-check",
      confidence: verified,
      source: ARTICLE_222,
      defaultOwner: "treasurer",
    });
  }

  if (f.isTicketed && tier) {
    requirements.push({
      id: "exeter.ticketing-approval",
      title: "Activities Team approval before ticket sales",
      action: "Wait for the Activities Team to approve the event, then list it on FIXR.",
      system: "FIXR",
      because: ["Sells tickets", "An Individual Event Risk Assessment is needed"],
      leadWorkingDays: null,
      confidence: verified,
      source: ARTICLE_222,
      defaultOwner: "treasurer",
    });
    notices.push({
      id: "exeter.fixr",
      tone: "warning",
      title: "Do not publish on FIXR yet",
      body: "FIXR lets you publish instantly, but this event must not be listed until the Activities Team has approved it.",
      confidence: verified,
      source: ARTICLE_222,
    });
  } else if (f.isTicketed && f.introducesNewHazards) {
    notices.push({
      id: "exeter.fixr-new-hazards",
      tone: "warning",
      title: "Hold the FIXR listing until the new hazards are covered",
      body: "Your annual risk assessment does not cover this event yet. List it on FIXR only after the Activities Team confirms how the new hazards are assessed.",
      confidence: "policy-check",
      source: ARTICLE_33,
    });
  } else if (f.isTicketed) {
    notices.push({
      id: "exeter.fixr-annual",
      tone: "info",
      title: "List on FIXR once your annual risk assessment is approved",
      body: "Events covered by an approved annual risk assessment can be advertised on your society's FIXR without a separate submission.",
      confidence: verified,
      source: DEADLINES,
    });
  }

  if (f.hasContractOrSponsorship) {
    requirements.push({
      id: "exeter.contracts",
      title: "Send contracts to the Guild to sign",
      action:
        "Email contracts and sponsorship agreements to activities@exeterguild.com. A society cannot sign on the Guild's behalf; Guild staff sign for you.",
      system: "Students' Guild",
      because: ["Contract or sponsorship to sign"],
      leadWorkingDays: null,
      confidence: verified,
      source: SPONSORSHIP,
      defaultOwner: "chair",
    });
  }

  const direct = spendGbp > EXETER.expenseClaimAdvisedMaxGbp || f.hasSupplierInvoice;
  return {
    requirements,
    notices,
    payment: direct
      ? {
          id: "exeter.direct-payment",
          label: isAu ? "Athletic Union club account" : "Invoice, purchase order or Guild credit card",
          rationale: isAu
            ? "Pay from your club account using the AU finance process. Confirm the route with the AU office."
            : `The Guild recommends paying suppliers directly for anything over £${EXETER.expenseClaimAdvisedMaxGbp}, so no student is out of pocket. Invoices take 3 to 5 working days to review and are paid on Wednesdays.`,
          warnings: [
            "The event must be approved before an invoice is paid or a purchase order raised.",
            ...(f.hasSupplierInvoice ? ["Ask suppliers to invoice the society, not an individual member."] : []),
          ],
          source: isAu ? null : INVOICES,
        }
      : {
          id: "exeter.expense-claim",
          label: isAu ? "Athletic Union club account" : "Expense claim",
          rationale: isAu
            ? "Pay from your club account using the AU finance process. Confirm the route with the AU office."
            : `Spend is £${EXETER.expenseClaimAdvisedMaxGbp} or less with no supplier invoice, so a member can pay and claim it back.`,
          warnings: ["Each claim needs the receipt; digital receipts also need a bank screenshot as proof of purchase."],
          source: isAu ? null : EXPENSES,
        },
  };
}

export const exeterRulebook: Rulebook = {
  id: "exeter",
  name: "University of Exeter Students' Guild",
  university: "University of Exeter",
  shortName: "Exeter",
  version: "2026.2",
  academicYear: "2026/27",
  bodies: [
    { id: EXETER_GUILD, name: "Students' Guild society", shortName: "Guild" },
    {
      id: EXETER_AU,
      name: "Athletic Union sports club",
      shortName: "AU",
      notice:
        "About 53 sports clubs sit under the Exeter Athletic Union, not the Guild. Society OS applies Guild rules as a starting point; confirm AU procedures and deadlines with the AU office.",
    },
  ],
  calendar: {
    // Policy-check: Christmas closure dates change yearly. Review each summer.
    closures: [
      { from: "2026-12-24", to: "2027-01-01", label: "Christmas closure" },
      { from: "2027-12-24", to: "2028-01-03", label: "Christmas closure" },
      { from: "2028-12-22", to: "2029-01-01", label: "Christmas closure" },
    ],
  },
  systems: ["my.exeterguild.com", "FIXR"],
  presets: [
    {
      id: "exeter-summer-ball",
      label: "180-guest ball with speaker and FIXR tickets",
      trigger: "high",
      bodyId: EXETER_GUILD,
      daysAhead: 40,
      text: "Law Society summer ball on {date} at a hotel in Exeter city centre for 180 guests, with an external after-dinner speaker. Tickets £45 on FIXR. Venue and catering £6,300 under a venue contract, DJ £350, decorations £200.",
    },
    {
      id: "exeter-campus-social",
      label: "Small campus social under £500",
      trigger: "low",
      bodyId: EXETER_GUILD,
      daysAhead: 14,
      text: "Film Society free pizza and movie night on {date} in our usual campus room for about 35 members. Spending £180 on pizza and £40 on snacks.",
    },
    {
      id: "exeter-au-surf-trip",
      label: "AU surf club weekend away",
      trigger: "high",
      bodyId: EXETER_AU,
      daysAhead: 50,
      text: "Surf Club weekend trip to Newquay on {date}, 24 members, two nights in a surf lodge, minibus hire and surf coaching from the lodge's instructors. Lodge £1,440, minibus £380, fuel £120. Members pay £85 each.",
    },
  ],
  rules,
};
