import { caf, YES_NO } from "./helpers";

const REFUND_TYPE = "type";
const INDIVIDUAL = "Individual Refund";
const MASS_ALL = "Mass Refund (All Purchases)";
const MASS_PARTIAL = "Mass Refund (All Purchases - Partial Amount)";
const MASS_SELECT = "Mass Refund (Select Individuals)";

/** For products bought through the Union shop only. */
export const REFUND = caf("refund", "Refunds", ["imperial.refund"], [
  { id: REFUND_TYPE, label: "What type of refund are you requesting?", kind: "choice", required: true, options: [INDIVIDUAL, MASS_ALL, MASS_PARTIAL, MASS_SELECT] },
  { id: "product", label: "Please provide the product name", kind: "text", required: true, maxLength: 200, help: "Exactly as it appears in the Union shop, so the team can find it." },
  { id: "cost", label: "Product cost", kind: "number", required: true },
  { id: "amount", label: "How much are you refunding?", kind: "number", help: "Only for partial refunds.", showIf: { field: REFUND_TYPE, in: [INDIVIDUAL, MASS_PARTIAL] } },
  { id: "student", label: "Student who requested refund", kind: "text", required: true, enterOnForm: true, showIf: { field: REFUND_TYPE, in: [INDIVIDUAL] } },
  { id: "order", label: "Order Number", kind: "text", enterOnForm: true, help: "Leave blank if you do not have it.", showIf: { field: REFUND_TYPE, in: [INDIVIDUAL] } },
  { id: "mass-file", label: "Please upload a file for Mass refunds", kind: "upload", required: true, help: "For selected individuals: only the people eligible, their order number and the amount for each. Keep this file out of Society OS.", showIf: { field: REFUND_TYPE, in: [MASS_ALL, MASS_PARTIAL, MASS_SELECT] } },
  { id: "reason", label: "Why you are issuing a refund for this purchase/purchases?", kind: "longtext", required: true, maxLength: 1500 },
  { id: "other", label: "Please provide any other relevant information", kind: "longtext", maxLength: 1500 },
]);

const LOCATION = "location";
const ORG_TYPE = "org-type";

export const SPONSORSHIP = caf("sponsorship", "Sponsorship Agreement", ["imperial.sponsorship"], [
  { id: "sponsor", label: "Organisation/ Sponsor Name", kind: "text", required: true, maxLength: 200 },
  { id: "contact-name", label: "Full Name of Primary Sponsor Contact", kind: "text", required: true, enterOnForm: true },
  { id: "contact-position", label: "Position in Organisation", kind: "text", required: true, maxLength: 150 },
  { id: "contact-email", label: "Sponsor Contact Email", kind: "text", required: true, enterOnForm: true },
  { id: LOCATION, label: "Location of Organisation", kind: "choice", required: true, options: ["Within the UK", "Outside the UK"] },
  { id: "location-where", label: "Where is your sponsor located?", kind: "text", maxLength: 150, showIf: { field: LOCATION, in: ["Outside the UK"] } },
  { id: ORG_TYPE, label: "Organisation Type", kind: "choice", required: true, options: ["Charity", "Finance", "Healthcare", "Automobiles", "Other"] },
  { id: "org-type-other", label: "If 'Other'", kind: "text", required: true, maxLength: 150, showIf: { field: ORG_TYPE, in: ["Other"] } },
  { id: "fee", label: "Sponsorship Fee Exclusive of VAT", kind: "number", required: true },
  { id: "vat", label: "VAT", kind: "number", required: true },
  { id: "start", label: "Agreement Start Date", kind: "date", required: true },
  { id: "end", label: "Agreement End Date", kind: "date", required: true, help: "Agreements end by 31 July." },
  { id: "group-obligations", label: "Sponsorship activities and additional obligations of the Student Group", kind: "longtext", required: true, maxLength: 2000 },
  { id: "sponsor-obligations", label: "Obligations of the Sponsor", kind: "longtext", required: true, maxLength: 2000 },
  { id: "other", label: "Please provide any other relevant information:", kind: "longtext", maxLength: 1500 },
  { id: "sponsor-contract", label: "If your Sponsor wishes us to review any supporting contracts or Terms & Conditions, please upload these here.", kind: "upload", help: "A Word document or PDF. Students cannot sign a sponsor's contract." },
  { id: "sre", label: "I have read and confirm that this sponsorship agreement aligns with Imperial College Union's Principals of Socially Responsible Engagement", kind: "confirm", required: true, options: ["Yes"] },
  { id: "terms", label: "I have read and agree to the Terms & Conditions", kind: "confirm", required: true, options: ["Yes"] },
]);

const FUND = "fund";
const HARLINGTON = ["Harlington Fund"] as const;
const ADF = ["Activity Development Fund (ADF)"] as const;
const TRIPS = ["Trips Fund"] as const;
const REACH = ["Expanding Reach Fund"] as const;
const HAD_HARLINGTON = "h-previous";
const HAS_PROPOSAL = "r-has-proposal";
const REACH_GROUPS = "r-underrepresented";

export const FUNDING = caf("funding", "Funding Applications", ["imperial.grants"], [
  { id: FUND, label: "Which funding application would you like to fill out?", kind: "choice", required: true, options: [...HARLINGTON, ...ADF, ...TRIPS, ...REACH] },

  { id: "h-size", label: "Is your application Minor, Moderate, or Major?", kind: "choice", required: true, options: ["Minor", "Moderate", "Major"], showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-amount", label: "What is the total amount you are applying for?", kind: "number", required: true, showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-purpose", label: "What is the purpose of submitting this grant application and how would your members benefit?", kind: "longtext", required: true, maxLength: 1000, showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-breakdown", label: "Please attach a breakdown of costs for the total amount", kind: "upload", required: true, help: "Item description, item cost and a final total, with competitive quotes where relevant.", showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-why", label: "Why do you think that this proposal should be supported by the Harlington Grants Fund Committee?", kind: "longtext", required: true, maxLength: 1000, showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-values", label: "Which of the following Harlington values does this application align with?", kind: "multi", required: true, options: ["Student Community Impact", "Equity and Inclusion", "Merit", "Outside benefit", "Sustainability", "Impact Measures"], showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-values-how", label: "Please elaborate on how this application links to the value based criteria above?", kind: "longtext", required: true, maxLength: 1000, showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-operational", label: "How would this application be operationally effective?", kind: "longtext", required: true, maxLength: 800, showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-finances", label: "Please give details of your Club, Society or Project's current finances", kind: "longtext", required: true, maxLength: 2000, help: "Amount held, what it will be spent on, income including sponsorship, and annual spending.", showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-own-funds", label: "Please give details as to why the bid cannot be provided out of the Club, Society or Project’s own funds", kind: "longtext", required: true, maxLength: 1500, showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-other-support", label: "Have any other sources of financial support been confirmed from Imperial College Trust?", kind: "longtext", required: true, maxLength: 1000, help: "For example an approved ADF or Trips Fund application.", showIf: { field: FUND, in: HARLINGTON } },
  { id: HAD_HARLINGTON, label: "Have you received any Harlington funding in the last three years?", kind: "choice", required: true, options: YES_NO, showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-previous-details", label: "Please provide the details of the previous applications made by your Club, Society or Project to the Harlington Committee", kind: "longtext", maxLength: 1500, help: "Date of application, amount requested, amount awarded and date of report.", showIf: { field: HAD_HARLINGTON, in: ["Yes"] } },
  { id: "h-duration", label: "How long do you think your project is going to take to complete?", kind: "text", required: true, maxLength: 300, help: "Most projects are expected to finish within 1 year.", showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-storage", label: "If applicable, please provide details of where the Club, Society or Project intends to safely store the equipment listed in the application, and what steps you have taken to ensure that sufficient storage space is available?", kind: "longtext", maxLength: 1500, showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-evidence", label: "Please provide any further evidence to support your application", kind: "upload", showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-read", label: "By completing and submitting this form you confirm the following:", kind: "confirm", required: true, options: ["You have read the criteria and eligibility on the ICU Harlington Page"], showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-receipts", label: "1. Produce receipts as proof that any money awarded has been spent as specified in this application.", kind: "confirm", required: true, options: ["Yes"], showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-safeguard", label: "2. Safeguard equipment bought with Trust funds and produce it on request", kind: "confirm", required: true, options: ["Yes"], showIf: { field: FUND, in: HARLINGTON } },
  { id: "h-report", label: "3. Produce a report for the Committee detailing how the award of money has been spent.", kind: "confirm", required: true, options: ["Yes"], showIf: { field: FUND, in: HARLINGTON } },

  { id: "a-purpose", label: "Application Purpose", kind: "multi", required: true, options: ["New or growing activity", "Unbudgeted success"], showIf: { field: FUND, in: ADF } },
  { id: "a-amount", label: "What is the total amount you would like to receive from the Activities Development Fund for this application?", kind: "number", required: true, showIf: { field: FUND, in: ADF } },
  { id: "a-previous", label: "Has your Club or Society received funding from the Activities Development Fund in this academic year already?", kind: "text", required: true, maxLength: 300, help: "If yes, give the date and amount.", showIf: { field: FUND, in: ADF } },
  { id: "a-impact", label: "Please explain how receiving this funding would impact your Club or Society?", kind: "longtext", required: true, maxLength: 2000, showIf: { field: FUND, in: ADF } },
  { id: "a-breakdown", label: "Please provide an itemised breakdown of the funding you have requested/how the funds would be spent?", kind: "upload", required: true, showIf: { field: FUND, in: ADF } },
  { id: "a-policy", label: "I have read the ADF Policy prior to submitting this application.", kind: "confirm", options: ["Yes"], showIf: { field: FUND, in: ADF } },

  { id: "t-trip", label: "Please state the name and activity proposal ID for your trip", kind: "text", required: true, maxLength: 200, help: "Not eligible without a submitted trip proposal.", showIf: { field: FUND, in: TRIPS } },
  { id: "t-budget", label: "Please state the trip budget for your proposed trip", kind: "text", required: true, maxLength: 200, help: "Not eligible without a submitted trip budget.", showIf: { field: FUND, in: TRIPS } },
  { id: "t-start", label: "What is the start date of your trip?", kind: "date", required: true, showIf: { field: FUND, in: TRIPS } },
  { id: "t-end", label: "What is the end date of your trip?", kind: "date", required: true, showIf: { field: FUND, in: TRIPS } },
  { id: "t-non-members", label: "Will there be any non- members intending to attend this trip?", kind: "choice", required: true, options: YES_NO, help: "Trip funding cannot subsidise non-members.", showIf: { field: FUND, in: TRIPS } },
  { id: "t-attendees", label: "How many people do you expect to attend this proposed trip?", kind: "number", required: true, showIf: { field: FUND, in: TRIPS } },
  { id: "t-income", label: "What is the total income planned for this proposed trip?", kind: "number", required: true, showIf: { field: FUND, in: TRIPS } },
  { id: "t-amount", label: "How much funding would you like to apply for?", kind: "number", required: true, showIf: { field: FUND, in: TRIPS } },
  { id: "t-breakdown", label: "Please upload a breakdown of how this funding will be used if awarded", kind: "upload", required: true, showIf: { field: FUND, in: TRIPS } },
  { id: "t-impact", label: "Please explain how receiving this funding would impact your Club or Societies Trip?", kind: "longtext", required: true, maxLength: 2000, showIf: { field: FUND, in: TRIPS } },
  { id: "t-evidence", label: "Please attach any further evidence to support your application", kind: "upload", showIf: { field: FUND, in: TRIPS } },
  { id: "t-report", label: "If my application is successful I agree to submit a Trip Report within 3 weeks of the end of this trip", kind: "confirm", options: ["Yes"], showIf: { field: FUND, in: TRIPS } },
  { id: "t-policy", label: "I have read the Trip Funding Policy prior to submitting this application.", kind: "confirm", options: ["Yes"], showIf: { field: FUND, in: TRIPS } },

  { id: HAS_PROPOSAL, label: "Have you submitted an Event Proposal?", kind: "choice", required: true, options: YES_NO, showIf: { field: FUND, in: REACH } },
  { id: "r-proposal-id", label: "Please let us know your Event Proposal ID", kind: "text", required: true, maxLength: 60, showIf: { field: HAS_PROPOSAL, in: ["Yes"] } },
  { id: "r-title", label: "What's the title of your Give it a Go activity?", kind: "text", required: true, maxLength: 200, help: "Funded activity follows the Give it a Go principles: accessible and inclusive.", showIf: { field: FUND, in: REACH } },
  { id: "r-whats-on", label: "Have you created a 'What's on' and categorised it as a 'Give it a Go' event?", kind: "choice", required: true, options: YES_NO, showIf: { field: FUND, in: REACH } },
  { id: "r-aims", label: "What is this event/activity hoping to achieve?", kind: "multi", required: true, options: ["Address participation barriers students face at Imperial", "Expand your club/society reach to underrepresented or marginalised students", "Engaging students that don't currently engage with your society"], showIf: { field: FUND, in: REACH } },
  { id: "r-barriers", label: "What barriers is this event/activity attempting to address?", kind: "multi", options: ["Time", "Academic Commitments", "Cost", "Lack of awareness or information", "Confidence or social anxieties", "Your club or societies perception"], showIf: { field: FUND, in: REACH } },
  { id: REACH_GROUPS, label: "Is your event/activity expanding reach to any marginalised or underrepresented groups?", kind: "choice", required: true, options: YES_NO, showIf: { field: FUND, in: REACH } },
  { id: "r-groups", label: "Please tell us which underrepresented or marginalised group(s) you are looking to engage with", kind: "longtext", required: true, maxLength: 1000, help: "Describe groups, never individual students.", showIf: { field: REACH_GROUPS, in: ["Yes"] } },
  { id: "r-how", label: "Please tell us how your event/activity address the barriers or engages underrepresented or marginalised groups", kind: "longtext", required: true, maxLength: 2000, showIf: { field: FUND, in: REACH } },
  { id: "r-amount", label: "Please tell us how much money you would need to support or adapt this event/activity", kind: "text", required: true, maxLength: 200, showIf: { field: FUND, in: REACH } },
  { id: "r-breakdown", label: "Please provide a breakdown of how this money would be spent", kind: "longtext", required: true, maxLength: 2000, showIf: { field: FUND, in: REACH } },
]);
