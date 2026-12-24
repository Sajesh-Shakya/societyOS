import type { FormField } from "../types";
import { caf, YES_NO } from "./helpers";

const BOOKING = "booking-type";
const SPRING = "Spring term repeat weekly (process CLOSED)";
const BOOKING_TYPES = ["Single", "Repeat weekly", "Repeat daily (Max. 5 consecutive)"] as const;

/** The closed spring-term allocation round is left out: the form marks it "process CLOSED". */
export const ROOM_BOOKING = caf("room-booking", "Room Booking", ["imperial.room-booking"], [
  { id: "title", label: "Activity Title", kind: "text", required: true, maxLength: 150 },
  { id: "description", label: "Activity Description", kind: "longtext", required: true, maxLength: 1500 },
  { id: "attendees", label: "Number of attendees", kind: "number", required: true },
  { id: "room", label: "Which room would you like to book?", kind: "text", required: true, maxLength: 150, help: "The form shows each room's capacity, bookable times and a link to its CELCAT calendar." },
  { id: BOOKING, label: "Booking type", kind: "choice", required: true, options: BOOKING_TYPES, help: `The form also lists "${SPRING}", which cannot be used.` },
  { id: "repeat-weeks", label: "Repeat for...", kind: "choice", required: true, options: ["Two weeks", "Three weeks", "Four weeks", "Five weeks", "Six weeks", "Seven weeks", "Eight weeks", "Nine weeks", "Ten weeks"], help: "An approved booking may not cover every week. The confirmation email lists any weeks that clashed.", showIf: { field: BOOKING, in: ["Repeat weekly"] } },
  { id: "repeat-days", label: "Repeat for", kind: "choice", required: true, options: ["Two days", "Three days", "Four days", "Five days"], help: "An approved booking may not cover every day. The confirmation email lists any days that clashed.", showIf: { field: BOOKING, in: ["Repeat daily (Max. 5 consecutive)"] } },
  { id: "start-date", label: "Start Date", kind: "date", required: true, help: "Must be a minimum of 5 working days after submission date." },
  { id: "start-time", label: "Start Time", kind: "time", required: true },
  { id: "end-time", label: "End Time", kind: "time", required: true },
  { id: "terms", label: "I have read and agree to the Imperial College Union Room Booking Terms and Conditions", kind: "confirm", required: true, options: ["Agree"] },
]);

const DIRECTION = "direction";
const PARKED_OUT = "collect-parked";
const FUEL_FULL = "collect-fuel-full";
const RETURNED_BAY = "return-bay";
const CONGESTION = "return-congestion";
const INCIDENT = "return-incident";
const COLLECTING = ["Collecting"] as const;
const RETURNING = ["Returning"] as const;

const declaration = (id: string, label: string, help?: string, collectingOnly = true): FormField => ({
  id, label, kind: "confirm", required: true, options: ["Yes"], help, ...(collectingOnly ? { showIf: { field: DIRECTION, in: COLLECTING } } : {}),
});

export const VEHICLE_CHECK = caf("vehicle-check", "Vehicle Check Form", ["imperial.minibus"], [
  { id: "booking-ref", label: "Minibus booking reference number", kind: "text", required: true, maxLength: 60 },
  { id: "drivers", label: "Approved Driver/s Name", kind: "text", required: true, enterOnForm: true },
  { id: "organiser-phone", label: "Trip/Activity organiser contact number", kind: "text", required: true, enterOnForm: true },
  { id: "vehicle", label: "Vehicle Hired", kind: "choice", required: true, options: ["CTO (SK-9)", "DXB (SK-15)", "AEP (SK-15)", "AEU (SK-15)", "CLY (SK-17)", "VOP (SK-5)"], help: "The number is the count of seats." },
  {
    id: "checks", label: "Tick to confirm following required checks were carried out.", kind: "multi", required: true,
    options: [
      "Engine Oil Level (between min and max)", "Brake Fluid Level (between min and max)", "Engine Coolant Level (between min and max)",
      "Power Steering Fluid Level (between min and max)", "Windscreen Washer Level (between min and max)", "Tyre Condition (pressure and tread depth)",
      "All Lights Functioning", "All Mirrors (unbroken and correctly adjusted)", "Jack Handle and Wheel brace present", "First Aid Kit Present", "Minibus Guide Present",
    ],
    help: "You may be fined for not carrying out every check.",
  },
  { id: "checks-missed", label: "If any of the above checks were not able to be carried out, please state why", kind: "longtext", maxLength: 1000, help: "If you notice a safety issue, do not drive the minibus and report it immediately." },
  { id: DIRECTION, label: "Are you returning or collecting the vehicle?", kind: "choice", required: true, options: ["Collecting", "Returning"] },

  { id: PARKED_OUT, label: "Was the vehicle parked in its allocated Minibus Bay?", kind: "choice", required: true, options: YES_NO, showIf: { field: DIRECTION, in: COLLECTING } },
  { id: "collect-parked-photo", label: "Upload here", kind: "upload", help: "A photo of where it was parked.", showIf: { field: PARKED_OUT, in: ["No"] } },
  { id: FUEL_FULL, label: "Is the fuel tank gauge full?", kind: "choice", required: true, options: YES_NO, showIf: { field: DIRECTION, in: COLLECTING } },
  { id: "collect-fuel-level", label: "Please state the level of fuel in the minibus.", kind: "text", required: true, maxLength: 120, help: "Lets the Union recharge the fuel to the group that used it before you.", showIf: { field: FUEL_FULL, in: ["No"] } },
  { id: "collect-charges", label: "I confirm I understand that it my responsibility to pay in a timely manner", kind: "confirm", required: true, options: ["If we enter a Congestion Zone, use any toll bridges or roads"], help: "An unpaid charge that becomes a penalty notice is recharged to you.", showIf: { field: DIRECTION, in: COLLECTING } },

  { id: RETURNED_BAY, label: "Please confirm you have returned the vehicle to its allocated Minibus Bay", kind: "choice", required: true, options: YES_NO, showIf: { field: DIRECTION, in: RETURNING } },
  { id: "return-bay-why", label: "Please state why?", kind: "longtext", required: true, maxLength: 1000, showIf: { field: RETURNED_BAY, in: ["No"] } },
  { id: "return-bay-photo", label: "Upload here", kind: "upload", help: "Photos of where it is parked.", showIf: { field: RETURNED_BAY, in: ["No"] } },
  { id: CONGESTION, label: "Have you entered the Congestion Zone or used any toll roads while on your CSP trip?", kind: "choice", required: true, options: YES_NO, showIf: { field: DIRECTION, in: RETURNING } },
  { id: "return-congestion-details", label: "Please note the details of any congestion/toll areas you may have entered on your trip.", kind: "longtext", required: true, maxLength: 1000, help: "Paying these on time is your responsibility.", showIf: { field: CONGESTION, in: ["Yes"] } },
  { id: INCIDENT, label: "Did you have an incident or accident?", kind: "choice", required: true, options: YES_NO, help: "Includes breakdowns, accidents and vehicle faults.", showIf: { field: DIRECTION, in: RETURNING } },
  { id: "return-incident-details", label: "Please provide a brief description here and complete the CoreStream process", kind: "longtext", required: true, maxLength: 1500, help: "Describe what happened to the vehicle. Do not name injured people here: that goes in the CoreStream report.", showIf: { field: INCIDENT, in: ["Yes"] } },
  { id: "return-incident-files", label: "Please upload files here", kind: "upload", required: true, help: "Attach any photos.", showIf: { field: INCIDENT, in: ["Yes"] } },
  { id: "return-issues", label: "Please state any minibus issues in the box below", kind: "longtext", maxLength: 1000, showIf: { field: DIRECTION, in: RETURNING } },
  { id: "return-issues-evidence", label: "Please upload evidence here", kind: "upload", showIf: { field: DIRECTION, in: RETURNING } },

  declaration("decl-true", "All submitted information is true and accurate at the time of submission.", undefined, false),
  declaration("decl-checks", "Vehicle checks included in this form have been fully carried out (before and after booking)", undefined, false),
  declaration("decl-keys", "Minibus keys must be returned to the Union Helpdesk", "Within 1 working day of the end of the booking.", false),
  declaration("decl-fuel", "The vehicle must be returned with a full tank of fuel and left in a clean and tidy state"),
  declaration("decl-alcohol", "Consumption of alcohol and smoking is illegal and not permitted in any vehicles at any time"),
  declaration("decl-capacity", "You must not exceed the seating capacity of the minibus.", "Exceeding it invalidates the insurance."),
  declaration("decl-charges", "Imperial College Union has the right to impose cancellation charges as well as misuse fines"),
  declaration("decl-law", "All drivers must drive in a responsible manner at all times and will obey the law"),
  declaration("decl-approved", "All drivers must be approved ICU drivers", "Drivers who are not approved are not insured."),
  declaration("decl-ban", "Imperial College Union has the right to ban drivers who are misusing the service"),
]);

const FOR = "for";
const GROUP_ONLY = "Our Student Group only";
const GROUP_AND_ONE = "Our Student Group and another UK Registered Charity";
const GROUP_AND_MANY = "Our Student Group and more than one other UK Registered Charity";
const ONE_CHARITY = "A UK Registered Charity";
const MANY_CHARITIES = "More than one UK Registered Charity";
const ALL = [GROUP_ONLY, GROUP_AND_ONE, GROUP_AND_MANY, ONE_CHARITY, MANY_CHARITIES] as const;
const WITH_CHARITY = [GROUP_AND_ONE, GROUP_AND_MANY, ONE_CHARITY, MANY_CHARITIES] as const;
const WITH_GROUP = [GROUP_ONLY, GROUP_AND_ONE, GROUP_AND_MANY] as const;
const HAS_NUMBER = "has-charity-number";
const SPECIFIC = "specific-purpose";

/** The form has one block per beneficiary choice with near-identical questions; they are merged here. */
export const FUNDRAISING = caf("fundraising", "Fundraising Request", ["imperial.fundraising"], [
  { id: FOR, label: "We will be fundraising for:", kind: "choice", required: true, options: ALL, help: "Requests with missing or incorrect information are not processed. Read the Fundraising Guidance first." },
  { id: "charity-name", label: "Name of Charity/ Organisation", kind: "text", required: true, maxLength: 300, help: "List every charity if there is more than one.", showIf: { field: FOR, in: WITH_CHARITY } },
  { id: HAS_NUMBER, label: "Does your Charity/ Organisation have a Registered Charity Number?", kind: "choice", required: true, options: YES_NO, help: "You may only fundraise for an organisation with a registered charity number. If the answer is No, speak to the Activities Team and do not start fundraising.", showIf: { field: FOR, in: WITH_CHARITY } },
  { id: "charity-number", label: "Registered Charity Number", kind: "text", required: true, maxLength: 200, help: "Check it on the official register for England and Wales, Scotland or Northern Ireland. Give one per charity.", showIf: { field: HAS_NUMBER, in: ["Yes"] } },
  { id: "permission", label: "Permission to fundraise", kind: "upload", required: true, help: "One confirmation per charity, with its name and number, your group's name, the activity, agreement to receive the funds, and the name and position of the person authorising.", showIf: { field: HAS_NUMBER, in: ["Yes"] } },
  { id: "methods", label: "What fundraising methods will you use?", kind: "multi", required: true, options: ["Card payments", "Cash", "Union Shop Products", "Charity Cash Bucket(s)"], help: "Card payments need a PDQ request on eActivities. Charity cash buckets are only offered when a charity is involved.", showIf: { field: FOR, in: ALL } },
  { id: "split", label: "Intended split of funds", kind: "text", required: true, maxLength: 300, showIf: { field: FOR, in: [GROUP_AND_ONE, GROUP_AND_MANY, MANY_CHARITIES] } },
  { id: "proposal-id", label: "What is your Activity Proposal ID?", kind: "text", required: true, maxLength: 60, showIf: { field: FOR, in: ALL } },
  { id: SPECIFIC, label: "Are you fundraising for a specific purchase, event or activity for your group?", kind: "choice", options: YES_NO, showIf: { field: FOR, in: WITH_GROUP } },
  { id: "specific-use", label: "If 'Yes', please describe what the funds will be used for.", kind: "longtext", required: true, maxLength: 1500, showIf: { field: SPECIFIC, in: ["Yes"] } },
  { id: "held-by-union", label: "We understand that all funds raised must be held by the Students’ Union and allocated or transferred in line with Union procedures.", kind: "choice", required: true, options: YES_NO, showIf: { field: FOR, in: ALL } },
  { id: "follow-policies", label: "We agree to follow Students’ Union fundraising and financial policies.", kind: "choice", required: true, options: YES_NO, showIf: { field: FOR, in: ALL } },
  { id: "donor-clarity", label: "How will you make it clear to donors who they are donating to and what their donation will support?", kind: "longtext", required: true, maxLength: 1500, showIf: { field: FOR, in: ALL } },
]);
