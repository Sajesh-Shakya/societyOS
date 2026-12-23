import type { EventFacts, RiskItem } from "./event";

type Input = EventFacts & { summaryMentionsFood: boolean };
type Template = RiskItem & { when: (f: Input) => boolean };

const r = (
  when: Template["when"],
  hazard: string,
  whoHarmed: string,
  initial: [number, number],
  controls: string,
  residual: [number, number],
  ownerRole: RiskItem["ownerRole"],
): Template => ({
  when,
  hazard,
  whoHarmed,
  likelihood: initial[0],
  severity: initial[1],
  controls,
  residualLikelihood: residual[0],
  residualSeverity: residual[1],
  ownerRole,
});

/**
 * Starter hazards keyed on confirmed facts. Used by the mock provider and whenever the live model
 * returns no usable risk items, so a plan never starts with an empty risk assessment.
 */
const LIBRARY: Template[] = [
  r(() => true, "Slips, trips and falls at the venue", "Attendees, committee", [3, 2], "Walk the space before doors open. Keep walkways and exits clear, tape down cables and clean spills straight away.", [2, 2], "chair"),
  r(() => true, "Medical emergency or injury", "Attendees", [2, 4], "Name a first-aid lead for the event. Know the venue address and nearest exit for an ambulance and keep a charged phone to hand.", [1, 4], "chair"),
  r((f) => f.isOffCampus, "Road travel to and from the venue", "Travelling members", [2, 4], "Use a licensed operator or approved drivers. Agree meeting points, take a headcount before every departure and share a committee contact number.", [1, 4], "trip_officer"),
  r((f) => f.isOvernight, "Member lost or separated overnight", "Travelling members", [3, 3], "Brief the group on the accommodation address and curfew plan. Use a buddy system and a group chat for check-ins.", [2, 3], "trip_officer"),
  r((f) => f.isOvernight, "Accommodation fire or security incident", "Travelling members", [1, 5], "Use reputable accommodation. Point out fire exits on arrival and keep room allocations with the trip lead.", [1, 4], "trip_officer"),
  r((f) => f.isInternational, "Lost documents, illness or disruption abroad", "Travelling members", [2, 4], "Check passports, visas and travel insurance before booking. Carry embassy and insurer emergency numbers.", [1, 4], "trip_officer"),
  r((f) => f.isCompetition, "Sports injury during play", "Players", [3, 3], "Warm up properly, use the correct protective kit and stop play for suspected head injuries. Confirm first-aid cover with the host.", [2, 3], "equipment_officer"),
  r((f) => f.isAdventureActivity, "Activity-specific injury (water, height, terrain or weather)", "Participants", [3, 4], "Use qualified instructors and inspected equipment. Check the forecast, match the activity to ability and set a clear turn-back rule.", [2, 4], "equipment_officer"),
  r((f) => f.headcount > 100, "Crowding at entry, exits or the bar", "Attendees, venue staff", [3, 3], "Agree capacity with the venue. Stagger arrivals, steward the entrance and keep fire exits clear.", [2, 3], "chair"),
  r((f) => f.hasExternalSpeaker, "Disruption or complaints linked to an external speaker", "Attendees, speaker", [2, 3], "Complete the union's speaker checks, brief the chair on handling disruption and have a plan to pause the event.", [1, 3], "chair"),
  r((f) => f.isLargePerformance, "Staging, sound and lighting equipment", "Performers, crew, audience", [2, 4], "Only trained crew rig equipment. Test electrical kit, keep sound within safe levels and keep the audience away from staging.", [1, 4], "equipment_officer"),
  r((f) => f.hasExternalCoach, "Unverified external coach or instructor", "Participants", [2, 4], "Have qualifications, insurance and DBS status checked through the union before the first session.", [1, 4], "chair"),
  r((f) => f.isTicketed || f.sellsMerch, "Cash handling and payment disputes", "Committee", [2, 2], "Take payment through the union's platform only. No cash or personal bank transfers.", [1, 2], "treasurer"),
  r((f) => f.summaryMentionsFood, "Food allergies", "Attendees", [2, 4], "Ask for dietary needs in advance, keep ingredient lists and label allergens on the day.", [1, 4], "secretary"),
];

const FOOD = /\b(food|pizza|cater|dinner|meal|snack|bake|bbq|barbecue|buffet|lunch|breakfast)/i;

export function starterRiskItems(facts: EventFacts, sourceText = ""): RiskItem[] {
  const input: Input = { ...facts, summaryMentionsFood: FOOD.test(`${facts.summary} ${sourceText}`) };
  return LIBRARY.filter((t) => t.when(input)).map(({ when: _when, ...item }) => item);
}

export const riskScore = (likelihood: number, severity: number): number => likelihood * severity;

export type RiskBand = "low" | "medium" | "high";
/** 5x5 matrix bands: 1-5 low, 6-12 medium, 15-25 high. */
export const riskBand = (score: number): RiskBand => (score >= 15 ? "high" : score >= 6 ? "medium" : "low");
