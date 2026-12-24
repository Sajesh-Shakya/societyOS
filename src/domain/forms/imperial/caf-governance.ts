import type { FormField } from "../types";
import { caf, YES_NO } from "./helpers";

const KIND = "kind";
const CONSTITUTION_KINDS = ["New Constitution", "Making Changes"] as const;

export const CONSTITUTION = caf("constitution", "Constitution Submission", ["imperial.summer-admin"], [
  { id: KIND, label: "Are you submitting a new constitution or making changes to your current approved constitution?", kind: "choice", options: CONSTITUTION_KINDS, required: true },
  { id: "agreed", label: "Please confirm the constitution you are submitting has been shared and agreed across your committee.", kind: "confirm", required: true, options: ["I confirm this constitution has been agreed by all committee members."], showIf: { field: KIND, in: CONSTITUTION_KINDS } },
  { id: "document", label: "Upload your agreed constitution, ensuring it is in the correct format and template provided.", kind: "upload", required: true, help: "A Word document in the Union's template.", showIf: { field: KIND, in: CONSTITUTION_KINDS } },
  { id: "members-told", label: "Please provide evidence you have made all members aware of the changes made:", kind: "upload", required: true, help: "Minutes from a general meeting, or the message sent to all members.", showIf: { field: KIND, in: ["Making Changes"] } },
  { id: "context", label: "Please provide any additional context or information you would like to share regarding your constitution.", kind: "longtext", required: true, maxLength: 2000, showIf: { field: KIND, in: CONSTITUTION_KINDS } },
  { id: "signature", label: "Signature", kind: "text", required: true, enterOnForm: true, help: "Signed on the form, on behalf of the full committee.", showIf: { field: KIND, in: CONSTITUTION_KINDS } },
]);

const CO_OPT_REASONS = [
  "There has been a resignation",
  "We have an approved Committee Structure Change Request",
  "The role is still vacant following the Summer Elections",
] as const;

export const CO_OPTING = caf("co-opting", "Co-Opting", ["imperial.co-opting"], [
  { id: "read-article", label: "Please confirm you have read and understood the co-opting knowledge base article.", kind: "confirm", required: true, options: ["I confirm"] },
  { id: "reason", label: "Why are you co-opting?", kind: "multi", required: true, options: CO_OPT_REASONS, help: "Pick every reason that applies if you are co-opting several roles." },
  { id: "advert", label: "Please provide evidence of your email to all members advertising the available role(s)", kind: "upload", required: true },
  { id: "meeting-date", label: "What was the date of your committee meeting?", kind: "date", required: true },
  { id: "attendees", label: "Who attended the committee meeting?", kind: "longtext", required: true, enterOnForm: true, help: "Full names and roles." },
  { id: "minutes", label: "Please provide the committee meeting notes.", kind: "upload", help: "Date and time, absentees, agenda, decisions, and every motion and vote on the co-option." },
  { id: "votes", label: "Please provide proof of all votes.", kind: "upload", required: true, help: "The vote must run on an online platform. Download the full results." },
  { id: "new-member", label: "Please provide us with the newly elected committee members details.", kind: "longtext", required: true, enterOnForm: true, help: "Format: Full Name, Position, CID, Mobile Number, Imperial Email Address." },
  { id: "extra", label: "Are there any additional details from this meeting you would like to share with us?", kind: "longtext", maxLength: 1500 },
  { id: "only-committee-voted", label: "Please confirm only officially elected committee members have voted in this co-option?", kind: "confirm", required: true, options: ["I confirm"] },
]);

const HAS_STORAGE = "has-storage";

export const STORAGE = caf("storage", "Requesting Storage", ["imperial.space-access"], [
  { id: "why", label: "Please tell us why you need this storage", kind: "longtext", required: true, maxLength: 1500, help: "For example easier access, better security, or no allocation for equipment you use regularly." },
  { id: "what", label: "What storage do you require for your equipment?", kind: "longtext", required: true, maxLength: 2000, help: "List the equipment, how you plan to store it and its estimated dimensions." },
  { id: "current", label: "How are you currently storing this equipment?", kind: "longtext", required: true, maxLength: 1500 },
  { id: HAS_STORAGE, label: "Does your club/society currently have storage allocated for your equipment?", kind: "choice", required: true, options: YES_NO },
  { id: "existing", label: "What storage does your club/society currently have?", kind: "longtext", required: true, maxLength: 1500, showIf: { field: HAS_STORAGE, in: ["Yes"] } },
]);

export const REPORT = caf("report", "Submitting a Report", ["imperial.activity-proposal", "imperial.grants", "imperial.new-group"], [
  { id: "which", label: "What report are you submitting?", kind: "choice", required: true, options: ["Trip Report", "Harlington Report", "Incubator Report"] },
  { id: "file", label: "Please submit here", kind: "upload", required: true },
]);

const ACCESS = "access-type";
const SECURE_CARDS = [
  "Secure Card 2 - IC Radio", "Secure Card 3 - Live Music", "Secure Card 4 - Art Club", "Secure Card 5 - Musical Theatre",
  "Secure Card 6 - UDH Storage", "Secure Card 7 - Mirror Cupboard", "Secure Card 9 - Union Gym Stores", "Secure Card 11 - Snooker Club",
  "Secure Card 13 - PhotoSoc", "Secure Card 20 - Underwater Club",
] as const;
const KEY_LISTS = [
  "Key List 101 - Basement Stores", "Key List 102 - West Basement Kit Room", "Key List 103 - Union Gym", "Key List 105 - Music Practice Room",
  "Key List 106 - Art Room", "Key List 107 - West Basement Media Suite", "Key List 108 - IC Radio", "Key List 109 - Music Control Room",
  "Key List 111 - All Media Spaces", "Key List 112 - Sci Fi", "Key List 113 - Underwater Storage", "Key List 114 - Caving", "Union Concert Hall",
] as const;

export const SPACE_ACCESS = caf("space-access", "Space Access Request", ["imperial.space-access"], [
  { id: "checked-list", label: "Please confirm you have checked the Key List access sheet before requesting access", kind: "confirm", required: true, options: ["I have checked the list access"] },
  { id: ACCESS, label: "What type of access do you need?", kind: "choice", required: true, options: ["Secure Card Access", "Personal/CID Access", "Both"] },
  { id: "secure-cards", label: "Which secure card(s) do you need access to?", kind: "multi", options: SECURE_CARDS, showIf: { field: ACCESS, in: ["Secure Card Access", "Both"] } },
  { id: "key-lists", label: "Which space(s) do you need personal CID access to?", kind: "multi", options: KEY_LISTS, showIf: { field: ACCESS, in: ["Personal/CID Access", "Both"] } },
  { id: "members", label: "Upload your list of members here as an excel sheet", kind: "upload", required: true, help: "Full names and CIDs only, in separate columns, with the key list number beside each name if you have more than one. Keep this file out of Society OS." },
  { id: "members-only", label: "Please confirm that only members of your CSP have been added to the excel sheet", kind: "confirm", required: true, options: ["Yes"] },
]);

const EMAIL_TYPE = "request-type";

export const EMAIL = caf("email", "Email Management", ["imperial.space-access"], [
  { id: "account", label: "Role account name (that you need support with)", kind: "text", required: true, maxLength: 120, help: "For example ferretpresident@ic.ac.uk." },
  { id: EMAIL_TYPE, label: "Request type", kind: "choice", required: true, options: ["Role account extension request", "Password reset", "Display name change request"] },
  { id: "display-name", label: "New Display Name", kind: "text", required: true, maxLength: 120, showIf: { field: EMAIL_TYPE, in: ["Display name change request"] } },
]);

