# PRD-1: Core Web App, University Rules Engine, Nebius Orchestrator & WhatsApp FAQ Bot

## Objective
Ship a public, login-free Next.js + Supabase web application on Vercel that:
1. Accepts a society event/trip description (or pasted committee chat) for **Imperial College Union** or **University of Exeter Students' Guild**.
2. Runs deterministic university compliance checks + parallel Nebius AI generators for a **Guided Risk Assessment**, **Guided Budget & Break-Even Calculator**, and **Member Event FAQs**.
3. Persists the plan in Supabase (`is_demo = true`) at a shareable `/plan/[id]` URL with downloadable `.ics` deadlines and an embedded **WhatsApp Member Q&A Simulator** wired to `/api/webhooks/linq`.

## 1. Database Schema (Supabase Migration)
Create 4 new tables with RLS enabled and public `SELECT` / `INSERT` / `UPDATE` policies where `is_demo = true`:

- `event_plans`:
  - `id` (uuid, primary key, default `gen_random_uuid()`)
  - `university` (text, `'imperial' | 'exeter'`, not null)
  - `title` (text, not null)
  - `summary` (text, not null)
  - `event_date` (date, nullable)
  - `headcount` (int, default 15)
  - `estimated_spend_gbp` (numeric, default 0)
  - `readiness_status` (text, `'READY' | 'ACTION_REQUIRED'`, not null)
  - `compliance_flags` (jsonb, not null — array of `{ id, title, severity, leadTimeWorkingDays, dueDate, actionRequired, citationTitle, citationUrl }`)
  - `whatsapp_announcement` (text, not null)
  - `is_demo` (boolean, default `true`, not null)
  - `created_at` (timestamptz, default `now()`)

- `risk_items`:
  - `id` (uuid, primary key, default `gen_random_uuid()`)
  - `plan_id` (uuid, references `event_plans(id)` on delete cascade)
  - `hazard` (text, not null)
  - `who_harmed` (text, not null)
  - `initial_score` (text, not null — e.g. `'Medium (3x3)'`)
  - `controls` (text, not null)
  - `residual_score` (text, not null — e.g. `'Low (1x3)'`)
  - `is_demo` (boolean, default `true`, not null)

- `budget_items`:
  - `id` (uuid, primary key, default `gen_random_uuid()`)
  - `plan_id` (uuid, references `event_plans(id)` on delete cascade)
  - `category` (text, not null)
  - `description` (text, not null)
  - `amount_gbp` (numeric, not null)
  - `item_type` (text, `'income' | 'expense'`, not null)
  - `payment_route` (text, not null)
  - `is_demo` (boolean, default `true`, not null)

- `event_faqs`:
  - `id` (uuid, primary key, default `gen_random_uuid()`)
  - `plan_id` (uuid, references `event_plans(id)` on delete cascade)
  - `question_topic` (text, not null)
  - `answer_text` (text, not null)
  - `is_demo` (boolean, default `true`, not null)

## 2. Deterministic Rules Engine (`src/lib/university-rules.ts`)
Implement `evaluateUniversityRules(input: ExtractedEventParams)` returning deterministic compliance flags, payment routing, and working-day deadlines:

### Imperial College Union (`university === 'imperial'`)
- **Event Budget Rule:** If `estimatedSpendGbp >= 500` OR `sellsTicketsOrMerch === true`, trigger `BLOCKER` / `ACTION_REQUIRED`: *"Event Budget required via eActivities (allow up to 10 working days per approver)."* Cite ICU Event Budget Guidance (`https://www.imperialcollegeunion.org/activities/running-a-csp/finance/event-budgets`).
- **Activity Proposal & Risk Assessment:** If `isOffCampusTrip === true` OR `isSportsCompetition === true`, trigger `ACTION_REQUIRED`: *"Activity Proposal & External Risk Assessment required on eActivities (10 working days lead time)."* Cite ICU Activity Proposals (`https://www.imperialcollegeunion.org/activities/running-a-csp/events-and-trips`).
- **Room Booking Rule:** If `needsRoomBooking === true`, trigger `ACTION_REQUIRED`: *"Submit Ad-Hoc Room Booking via Committee Admin Form at least 5 working days in advance."*
- **Coach / Instructor Rule:** If `involvesExternalCoach === true`, trigger `ACTION_REQUIRED`: *"Verify Coach Registration, DBS check, and Governing Body licence (e.g., BJA/UKBJJ); note £40/hr Union rate cap."*
- **Payment & Contract Routing:** Recommend **Purchase Order** (`>= £500` or supplier invoice, 10-day lead time), **Union Credit Card** (online/non-invoice vendor), or **Expense Claim** (small one-off spend), and explicitly warn: *"Students are not authorised to sign supplier contracts on behalf of the Union."*

### University of Exeter Students' Guild (`university === 'exeter'`)
- **Individual Risk Assessment & Lead Times (`my.exeterguild.com`):**
  - If `isOvernightTrip === true`: Trigger `ACTION_REQUIRED` with **20 working days** lead time (*"Mandatory Individual Risk Assessment + emergency contact roster for overnight trips outside Exeter"*).
  - Else if `hasExternalSpeaker === true` OR `isLargePerformance === true`: Trigger `ACTION_REQUIRED` with **15 working days** lead time (*"Mandatory Individual Risk Assessment for external speakers or public performances"*).
  - Else if `headcount > 150` OR `isAdventureSport === true`: Trigger `ACTION_REQUIRED` with **10 working days** lead time (*"Mandatory Individual Risk Assessment for events >150 attendees or adventure activities"*).
  - Else: *"Covered under Society Annual Risk Assessment unless introducing new hazards."*
- **Event Budget Rule:** If `estimatedSpendGbp > 500`, flag *"Compulsory Event Budget (>£500 threshold); formal Guild pre-submission required for large performances/trips abroad, otherwise retain for Guild audit."*
- **Ticketing & Contracts:** If `sellsTicketsOrMerch === true`, route ticketing to **FIXR** post-approval and warn against signing external contracts or sponsorship agreements without Guild review.

## 3. API Endpoints
1. **`POST /api/orchestrate`**:
   - Input: `{ university: 'imperial' | 'exeter', rawInput: string, mode?: 'plan' | 'chat_extract' }`
   - Calls Nebius Token Factory (`NEBIUS_BASE_URL`, `NEBIUS_MODEL_ID`, 12s timeout) with structured JSON output to extract event parameters, generate 4–6 tailored `risk_items`, 4–6 `budget_items`, 5 `event_faqs`, and a ready-to-paste `whatsapp_announcement`.
   - Runs `evaluateUniversityRules()` deterministically on the extracted parameters.
   - Inserts `event_plans`, `risk_items`, `budget_items`, and `event_faqs` into Supabase (`is_demo = true`).
   - Returns `{ planId, plan, riskItems, budgetItems, faqs, telemetry: { model, latencyMs, tokensPerSec } }`.
2. **`POST /api/webhooks/linq`**:
   - Supports both live Linq `message.received` webhook payloads AND web simulator calls `{ planId, question }`.
   - Fetches the target `event_plans` + `event_faqs` from Supabase, generates a concise WhatsApp-ready answer via Nebius Token Factory (`<2s` target, grounded strictly in the plan's facts—if unknown, says *"I've flagged this for the committee to confirm"*), and if a Linq `chatId` is present, sends the reply via `POST https://api.partner.v3/chats/{chatId}/messages` with an `idempotency_key`.
3. **`GET /api/plans/[id]/ics`**:
   - Generates a valid `text/calendar` `.ics` file containing backward-calculated Union/Guild submission deadlines.

## 4. Frontend Screens (Zero Login Wall)
- **`src/app/page.tsx`**:
  - Clean header with `<NebiusModelBadge />` (`model | latency ms | tok/s`).
  - University toggle (`Imperial College Union` vs. `Exeter Students' Guild`) + 3 one-click preset buttons:
    1. **Imperial BUCS Nationals Trip** (*"15 judoka to BUCS Nationals March 13-14, hotel + minibus, £800 total spend, £35 member contribution"*)
    2. **Imperial Custom Fleece Order** (*"25 custom-embroidered club fleeces at £35 each via SUMS shop, supplier invoice £650"*)
    3. **Exeter Charity Ball & Speaker** (*"180 guests at Exeter venue, external keynote speaker, £1,400 spend, £12 FIXR tickets"*)
  - Mode toggle: **Plan Event / Trip** vs. **Extract from Committee Chat** (pre-filled with an anonymized committee chat snippet).
  - Live results view with 4 tabs:
    1. **Readiness & Deadlines** (`READY` / `ACTION REQUIRED` banner, deterministic rule cards with official citations, `.ics` download button, copyable WhatsApp announcement).
    2. **Guided Risk Assessment** (structured table + inline add/edit row).
    3. **Guided Budget & Break-Even** (income vs. expense table + live break-even attendee/ticket calculator).
    4. **WhatsApp Member FAQ Bot** (live interactive chat box wired to `/api/webhooks/linq` so visitors can test asking *"How much does it cost?"*, *"When is the deadline?"*, or *"Do I need a licence?"*).
- **`src/app/plan/[id]/page.tsx`**:
  - Shareable permalink rendering any saved plan from Supabase (including plans created via the Fetch.ai `ASI:One` agent).

