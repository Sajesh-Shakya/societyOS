/**
 * Deterministic university compliance rules (CLAUDE.md invariant #1).
 * Pure functions only: no I/O, no LLM, no clock reads. Every threshold and
 * lead time for Imperial College Union and the Exeter Students' Guild lives here.
 */
import type {
  ComplianceFlag,
  ExtractedEventParams,
  PaymentRouting,
  RulesResult,
} from "./types";

// ---------------------------------------------------------------- working days

/** England & Wales bank holidays (ISO dates). Extend yearly. */
export const UK_BANK_HOLIDAYS: ReadonlySet<string> = new Set([
  // 2026
  "2026-01-01", "2026-04-03", "2026-04-06", "2026-05-04", "2026-05-25",
  "2026-08-31", "2026-12-25", "2026-12-28",
  // 2027
  "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31",
  "2027-08-30", "2027-12-27", "2027-12-28",
  // 2028
  "2028-01-03", "2028-04-14", "2028-04-17", "2028-05-01", "2028-05-29",
  "2028-08-28", "2028-12-25", "2028-12-26",
]);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function parseIso(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

function toIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function isWorkingDay(iso: string): boolean {
  const day = parseIso(iso).getUTCDay();
  return day !== 0 && day !== 6 && !UK_BANK_HOLIDAYS.has(iso);
}

/** Latest submission date: `days` working days strictly before `eventIso`. */
export function subtractWorkingDays(eventIso: string, days: number): string {
  if (!ISO_DATE.test(eventIso)) throw new Error(`Invalid ISO date: ${eventIso}`);
  const d = parseIso(eventIso);
  let remaining = Math.max(0, Math.floor(days));
  while (remaining > 0) {
    d.setUTCDate(d.getUTCDate() - 1);
    if (isWorkingDay(toIso(d))) remaining -= 1;
  }
  return toIso(d);
}

/**
 * Working days in [from, to): `from` counts, `to` does not. This is the inverse of
 * subtractWorkingDays: workingDaysBetween(subtractWorkingDays(d, n), d) === n.
 * Negative when `to` is earlier than `from`.
 */
export function workingDaysBetween(fromIso: string, toIsoDate: string): number {
  if (fromIso === toIsoDate) return 0;
  const sign = fromIso < toIsoDate ? 1 : -1;
  const [start, end] = sign === 1 ? [fromIso, toIsoDate] : [toIsoDate, fromIso];
  const d = parseIso(start);
  const stop = parseIso(end);
  let count = 0;
  while (d < stop) {
    if (isWorkingDay(toIso(d))) count += 1;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return count * sign;
}

// -------------------------------------------------------------------- citations

const ICU_BUDGET = {
  citationTitle: "ICU Event Budget Guidance",
  citationUrl: "https://www.imperialcollegeunion.org/activities/running-a-csp/finance/event-budgets",
};
const ICU_EVENTS = {
  citationTitle: "ICU Activity Proposals (Events & Trips)",
  citationUrl: "https://www.imperialcollegeunion.org/activities/running-a-csp/events-and-trips",
};
const ICU_GENERAL = {
  citationTitle: "ICU Running a CSP",
  citationUrl: "https://www.imperialcollegeunion.org/activities/running-a-csp",
};
const GUILD = {
  citationTitle: "Exeter Students' Guild (my.exeterguild.com)",
  citationUrl: "https://my.exeterguild.com",
};

// ------------------------------------------------------------------------ rules

function flag(
  base: Omit<ComplianceFlag, "dueDate">,
  eventDate: string | null,
): ComplianceFlag {
  const dueDate =
    eventDate && ISO_DATE.test(eventDate) && base.leadTimeWorkingDays
      ? subtractWorkingDays(eventDate, base.leadTimeWorkingDays)
      : null;
  return { ...base, dueDate };
}

function imperialPayment(p: ExtractedEventParams): PaymentRouting {
  const warning = "Students are not authorised to sign supplier contracts on behalf of the Union.";
  if (p.estimatedSpendGbp >= 500 || p.hasSupplierInvoice) {
    return {
      route: "Purchase Order",
      rationale:
        p.estimatedSpendGbp >= 500
          ? "Spend of £500 or more must be raised as a Purchase Order."
          : "Supplier will invoice the Union, so a Purchase Order is required.",
      leadTimeWorkingDays: 10,
      warning,
    };
  }
  if (p.isOnlineVendor) {
    return {
      route: "Union Credit Card",
      rationale: "Online / non-invoice vendor under £500: use the Union Credit Card.",
      leadTimeWorkingDays: null,
      warning,
    };
  }
  return {
    route: "Expense Claim",
    rationale: "Small one-off spend under £500: pay personally and submit an Expense Claim with receipts.",
    leadTimeWorkingDays: null,
    warning,
  };
}

function evaluateImperial(p: ExtractedEventParams): { flags: ComplianceFlag[]; payment: PaymentRouting } {
  const flags: ComplianceFlag[] = [];
  const payment = imperialPayment(p);

  if (p.estimatedSpendGbp >= 500 || p.sellsTicketsOrMerch) {
    flags.push(
      flag(
        {
          id: "imperial-event-budget",
          title: "Event Budget required",
          severity: "BLOCKER",
          leadTimeWorkingDays: 10,
          actionRequired:
            "Event Budget required via eActivities (allow up to 10 working days per approver).",
          ...ICU_BUDGET,
        },
        p.eventDate,
      ),
    );
  }

  if (p.isOffCampusTrip || p.isSportsCompetition) {
    flags.push(
      flag(
        {
          id: "imperial-activity-proposal",
          title: "Activity Proposal & External Risk Assessment",
          severity: "ACTION_REQUIRED",
          leadTimeWorkingDays: 10,
          actionRequired:
            "Activity Proposal & External Risk Assessment required on eActivities (10 working days lead time).",
          ...ICU_EVENTS,
        },
        p.eventDate,
      ),
    );
  }

  if (p.needsRoomBooking) {
    flags.push(
      flag(
        {
          id: "imperial-room-booking",
          title: "Ad-Hoc Room Booking",
          severity: "ACTION_REQUIRED",
          leadTimeWorkingDays: 5,
          actionRequired:
            "Submit Ad-Hoc Room Booking via Committee Admin Form at least 5 working days in advance.",
          ...ICU_GENERAL,
        },
        p.eventDate,
      ),
    );
  }

  if (p.involvesExternalCoach) {
    flags.push(
      flag(
        {
          id: "imperial-coach",
          title: "Coach / Instructor verification",
          severity: "ACTION_REQUIRED",
          leadTimeWorkingDays: null,
          actionRequired:
            "Verify Coach Registration, DBS check, and Governing Body licence (e.g., BJA/UKBJJ); note £40/hr Union rate cap.",
          ...ICU_GENERAL,
        },
        p.eventDate,
      ),
    );
  }

  flags.push(
    flag(
      {
        id: "imperial-payment-route",
        title: `Payment route: ${payment.route}`,
        severity: "INFO",
        leadTimeWorkingDays: payment.leadTimeWorkingDays,
        actionRequired: `${payment.rationale} ${payment.warning ?? ""}`.trim(),
        ...ICU_BUDGET,
      },
      p.eventDate,
    ),
  );

  return { flags, payment };
}

function evaluateExeter(p: ExtractedEventParams): { flags: ComplianceFlag[]; payment: PaymentRouting } {
  const flags: ComplianceFlag[] = [];

  if (p.isOvernightTrip) {
    flags.push(
      flag(
        {
          id: "exeter-ira-overnight",
          title: "Individual Risk Assessment (overnight trip)",
          severity: "ACTION_REQUIRED",
          leadTimeWorkingDays: 20,
          actionRequired:
            "Mandatory Individual Risk Assessment + emergency contact roster for overnight trips outside Exeter (20 working days lead time).",
          ...GUILD,
        },
        p.eventDate,
      ),
    );
  } else if (p.hasExternalSpeaker || p.isLargePerformance) {
    flags.push(
      flag(
        {
          id: "exeter-ira-speaker-performance",
          title: "Individual Risk Assessment (speaker / performance)",
          severity: "ACTION_REQUIRED",
          leadTimeWorkingDays: 15,
          actionRequired:
            "Mandatory Individual Risk Assessment for external speakers or public performances (15 working days lead time).",
          ...GUILD,
        },
        p.eventDate,
      ),
    );
  } else if (p.headcount > 150 || p.isAdventureSport) {
    flags.push(
      flag(
        {
          id: "exeter-ira-large-adventure",
          title: "Individual Risk Assessment (>150 attendees / adventure)",
          severity: "ACTION_REQUIRED",
          leadTimeWorkingDays: 10,
          actionRequired:
            "Mandatory Individual Risk Assessment for events >150 attendees or adventure activities (10 working days lead time).",
          ...GUILD,
        },
        p.eventDate,
      ),
    );
  } else {
    flags.push(
      flag(
        {
          id: "exeter-ira-annual",
          title: "Covered by Society Annual Risk Assessment",
          severity: "INFO",
          leadTimeWorkingDays: null,
          actionRequired:
            "Covered under Society Annual Risk Assessment unless introducing new hazards.",
          ...GUILD,
        },
        p.eventDate,
      ),
    );
  }

  if (p.estimatedSpendGbp > 500) {
    flags.push(
      flag(
        {
          id: "exeter-event-budget",
          title: "Compulsory Event Budget (>£500)",
          severity: "ACTION_REQUIRED",
          leadTimeWorkingDays: null,
          actionRequired:
            "Compulsory Event Budget (>£500 threshold); formal Guild pre-submission required for large performances/trips abroad, otherwise retain for Guild audit.",
          ...GUILD,
        },
        p.eventDate,
      ),
    );
  }

  let payment: PaymentRouting;
  if (p.sellsTicketsOrMerch) {
    payment = {
      route: "FIXR Ticketing",
      rationale: "Route ticketing through FIXR once the event is approved.",
      leadTimeWorkingDays: null,
      warning:
        "Do not sign external contracts or sponsorship agreements without Guild review.",
    };
    flags.push(
      flag(
        {
          id: "exeter-ticketing",
          title: "Ticketing via FIXR & contract review",
          severity: "ACTION_REQUIRED",
          leadTimeWorkingDays: null,
          actionRequired: `${payment.rationale} ${payment.warning}`,
          ...GUILD,
        },
        p.eventDate,
      ),
    );
  } else {
    payment = {
      route: "Guild Finance",
      rationale: "Pay through the society's Guild-managed account and retain receipts for Guild audit.",
      leadTimeWorkingDays: null,
      warning: "Do not sign external contracts or sponsorship agreements without Guild review.",
    };
  }

  return { flags, payment };
}

export function evaluateUniversityRules(input: ExtractedEventParams): RulesResult {
  const { flags, payment } =
    input.university === "imperial" ? evaluateImperial(input) : evaluateExeter(input);

  const readinessStatus = flags.some((f) => f.severity === "BLOCKER" || f.severity === "ACTION_REQUIRED")
    ? "ACTION_REQUIRED"
    : "READY";

  return { readinessStatus, flags, paymentRouting: payment };
}
