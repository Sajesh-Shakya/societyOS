# Society OS — Product Requirements (v1)

**One-liner:** AI approval autopilot for UK student societies

## 1. Problem

Student committees turn over every year and lose what the last committee knew. Every event still needs
union approvals before money is committed or tickets go live, and the rules differ by institution.
UK higher education has about 2.86M students (HESA 2024/25), about 280 UCAS providers and roughly
400–600 HE/FE students' unions.

## 2. Positioning

Society OS is an **upstream layer**, not a replacement system of record.

| Layer | Examples | Society OS relationship |
| --- | --- | --- |
| Union system of record | eActivities + SUMS (Imperial), MemPlus / my.exeterguild.com (Exeter), MSL, UnionCloud | Kept. We prepare what gets submitted there. |
| Ticketing / sessions | FIXR, native, EverySession | Kept. We say when it is safe to publish. |
| Campus suites | Sociora, Rubric | Different approach: they replace the workspace, we do not. |
| Chat | WhatsApp | Kept. We turn chats into plans and give members a FAQ link. |

Society OS never submits to a union portal and never claims to. It produces copy-ready drafts.

## 3. Personas

- **Chair / President** — owns the event, wants to know what to file and by when.
- **Treasurer** — needs a break-even budget and the right payment route.
- **Secretary / Trip or Equipment Officer** — writes the risk assessment and chases owners.
- **Member** — asks price, time, kit and refund questions in WhatsApp.
- **Next year's committee** — inherits last year's events and clones them.
- **Students' Union staff (Phase 2)** — triage incoming submissions.

## 4. Release tiers

| Tier | Audience | Contents |
| --- | --- | --- |
| Public sandbox (free, no login) | Anyone | Landing, sandbox, demo plan permalinks, exports |
| Club workspace (free / low cost) | A society | Saved events, roles, checklist, clone to new academic year |
| Pro society | A society | Deadline reminder emails, shareable FAQ page, unanswered-question inbox |
| SU triage (Phase 2, B2B) | Union staff | Cross-society compliance views. Seam only in v1. |

v1 ships the first three without billing. Tier gating is a seam (`societies.plan`), not enforced.

## 5. Outcomes and acceptance criteria

### 5.1 Public entry (no auth wall)
- `/`, `/sandbox`, `/plan/[id]`, `/privacy`, `/terms` return HTTP 200 signed out.
- Landing shows a live Imperial vs Exeter rule preview computed by the real rule engine.
- Sandbox supports Imperial College Union and University of Exeter (Students' Guild or Athletic Union),
  one-click presets covering high- and low-trigger cases, "describe event" and "paste committee chat"
  modes, and a confirmation step that only asks for missing critical facts.
- A generated demo plan is saved at a permalink, contains no PII and is immutable on the server.
  Edits made on a demo stay in the visitor's browser.

### 5.2 Event plan workspace (demo and saved events share it)
- **Readiness:** status `Ready` / `Action Required` / `Deadline At Risk`; working-day deadlines counted
  back from the event date; source links; copy-ready submission drafts; `.ics` download; WhatsApp
  announcement.
- **Risk assessment:** editable hazards with who is harmed, initial and residual likelihood × severity,
  controls, owner role; CSV and Markdown export.
- **Budget:** editable income and expense lines, fixed or per head; ticket price, target headcount,
  break-even headcount, net surplus/deficit. Crossing a threshold (for example £200 or £500) changes the
  rule banners and payment route immediately, with no network call.
- **Member FAQ:** generated FAQs plus a Q&A box grounded in the event facts. Unknown questions get an
  honest "the committee needs to confirm" reply and are logged for officers (saved events only).
  A read-only shareable FAQ page exists for saved events.
- **Checklist:** one item per requirement with owner role (Chair, Treasurer, Secretary, Trip/Equipment
  Officer), status (`todo` / `drafted` / `submitted` / `approved`) and notes.

### 5.3 Signed-in society workspace
- Supabase Auth (magic link and email + password).
- Create a society, pick university and sub-body, invite members as `owner`, `committee` or `viewer`.
- Events persist. Any event can be cloned into a new academic year with its checklist reset.
- A cron-triggered endpoint (secret-protected) emails deadline reminders through an `EmailProvider`:
  Resend + React Email when configured, otherwise a DB/console outbox.

### 5.4 Trust and launch
- UK GDPR privacy page, terms with a not-legal-advice disclaimer, SEO metadata, OpenGraph image,
  loading/empty/error states, README deployment checklist.

## 6. Encoded rules (2026/27)

All rules live in `src/domain/rules/rulebooks/`. `verified` rules cite a union source; `policy-check`
rules are configurable defaults the UI labels "confirm with your union".

### Imperial College Union
| Rule | Trigger | Lead time | Confidence | Source |
| --- | --- | --- | --- | --- |
| Activity Proposal + Risk Assessment | Off-campus trip, competition, overnight or international trip, external speaker, adventure sport | 15 working days; early consultation flagged for overnight/international | verified | [Committee paper 7810](https://eactivities.union.ic.ac.uk/upfiles/committeemeetingpaper/7810), [Events & trips](https://www.imperialcollegeunion.org/activities/events-trips) |
| Event Budget | Spend ≥ £500 (inclusive) or ticketed / sells merch | 10 working days (configurable buffer) | verified threshold, policy-check buffer | same |
| Payment route | Spend ≥ £200 or supplier invoice → Purchase Order or Union credit card; otherwise an expense claim needs proof of purchase and a banking screenshot | — | verified | same |
| Ticketing / merch | Sell through SUMS Student Group Shop; external platforms need express Union permission | — | verified | [How to: selling tickets](https://imperialcollegeunion.freshdesk.com/support/solutions/articles/101000549731-how-to-selling-tickets-for-your-event) |
| Room booking | Ad-hoc room needed | 5 working days | policy-check | — |
| External coach | DBS / NGB licence verification | — | policy-check | — |
| Contracts | Students must not sign supplier contracts for the Union | — | policy-check | — |

### University of Exeter Students' Guild / Athletic Union
| Rule | Trigger | Lead time | Confidence | Source |
| --- | --- | --- | --- | --- |
| Athletic Union notice | Sub-body is AU (~53 sports clubs) | — | verified split; AU deadlines must be confirmed | [AU clubs](https://sport.exeter.ac.uk/studentsport/clubs/) |
| Guild Events Training | Any Individual Event RA | — | verified | [Article 222](https://my.exeterguild.com/articles/222-individual-event-risk-assessment-process-trips-speakers-large-scale-performances-and-150-attendees) |
| Individual Event RA | Highest match wins: overnight outside Exeter or international = 20; external speaker or large-scale performance = 15; > 150 attendees or adventure activity = 10; otherwise Annual RA unless new hazards | working days, excluding weekends, bank holidays and Christmas closure | verified | Article 222, [Article 33](https://my.exeterguild.com/articles/33-annual-risk-assessment-process) |
| RA sharing notice | RA submitted | — | verified | [Student privacy statement](https://www.exeterguild.com/policies/student-privacy-statement) |
| Event Budget | Spend > £500 (strict). Submit upfront for large-scale performances and trips abroad; otherwise keep for audit | — | verified | Guild guidance |
| Ticketing | Wait for Activities Team approval, then list on FIXR | — | verified | Guild guidance |
| Contracts / sponsorship | Consult the Guild before signing | — | verified | [MUN constitution 26/27](https://my.exeterguild.com/groups/8BVR4/file/M2PKM/mun-society-constitution-26-27) |

### Calendar
England & Wales bank holidays 2026–2028 were checked against `gov.uk/bank-holidays.json` on
2026-12-23. University closure windows are per-rulebook configuration and marked for annual review.

## 7. Out of scope for v1

Billing, portal submission, WhatsApp/SMS bots (seam only), SU staff views (seam only), universities
beyond Imperial and Exeter, native apps.
