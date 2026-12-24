import type { KeyDate } from "../types";
import { SRC } from "./sources";

const d = (
  id: string,
  date: string,
  title: string,
  action: string,
  source: KeyDate["source"],
  extra: Partial<Pick<KeyDate, "endDate" | "processId" | "confidence" | "cycle">> = {},
): KeyDate => ({ id: `imperial.${id}`, universityId: "imperial", date, title, action, source, confidence: "verified", ...extra });

/** Dates the Union published for 2026/27. Review each summer when the new year's pages go up. */
export const IMPERIAL_KEY_DATES: readonly KeyDate[] = [
  d("summer-admin-2026", "2026-08-16", "Constitution and core risk assessment due", "Submit both, or the group's finances stay locked.", SRC.constitutions, { processId: "imperial.summer-admin" }),
  d("coaches-term1-2026", "2026-09-06", "Coach registration closes for term 1", "Make sure every coach or instructor has sent their registration form.", SRC.coachRegister, { processId: "imperial.coaches" }),
  d("autumn-nominations-2026", "2026-10-05", "Autumn election nominations", "Tell members which roles are vacant and how to stand.", SRC.autumnElections, { endDate: "2026-10-13", processId: "imperial.elections", cycle: "imperial.autumn-elections-2026" }),
  d("autumn-voting-2026", "2026-10-19", "Autumn election voting", "Remind members to vote. Results are announced on 23 October.", SRC.autumnElections, { endDate: "2026-10-22", processId: "imperial.elections", cycle: "imperial.autumn-elections-2026" }),
  d("ssn-round1-2026", "2026-10-30", "Start Something New: round one closes", "Submit a new group application.", SRC.startSomethingNew, { processId: "imperial.new-group" }),
  d("grants-round1-2026", "2026-11-13", "Grants round one closes", "Submit ADF, Trips Fund and Harlington Fund applications. Outcomes by 4 December.", SRC.adf, { processId: "imperial.grants" }),
  d("coaches-term2-2027", "2027-01-08", "Coach registration closes for terms 2 and 3", "Register any coach starting after Christmas.", SRC.coachRegister, { processId: "imperial.coaches" }),
  d("grants-round2-2027", "2027-02-05", "ADF and Trips Fund round two closes", "Submit ADF and Trips Fund applications. Outcomes by 26 February.", SRC.adf, { processId: "imperial.grants" }),
  d("ssn-round2-2027", "2027-02-05", "Start Something New: round two closes", "Submit a new group application.", SRC.startSomethingNew, { processId: "imperial.new-group" }),
  d("harlington-round2-2027", "2027-02-19", "Harlington Fund round two closes", "Submit Harlington Fund applications.", SRC.harlington, { processId: "imperial.grants" }),
  d("incubator-report-2027", "2027-03-31", "Incubator report due", "New groups send their report to become permanent. The Union says 'by March': check the exact day.", SRC.incubator, { processId: "imperial.new-group", confidence: "policy-check" }),
  d("harlington-round3-2027", "2027-05-05", "Harlington Fund round three closes", "Submit Harlington Fund applications.", SRC.harlington, { processId: "imperial.grants" }),
  d("trips-round3-2027", "2027-05-07", "Trips Fund round three closes", "Submit Trips Fund applications for summer trips.", SRC.tripsFund, { processId: "imperial.grants" }),
  d("adf-round3-2027", "2027-05-14", "ADF round three closes", "Submit ADF applications.", SRC.adf, { processId: "imperial.grants" }),
  d("sponsorship-end-2027", "2027-07-31", "Sponsorship agreements end", "Every agreement stops today. Start next year's requests from 1 September.", SRC.sponsorshipSteps, { processId: "imperial.sponsorship" }),
  d("handover-2027", "2027-07-31", "Handover complete", "The new committee takes office on 1 August.", SRC.handover, { processId: "imperial.handover" }),
];
