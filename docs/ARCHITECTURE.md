# Society OS — Architecture

## 1. Shape

Next.js 15 App Router (TypeScript, Tailwind) on Vercel, Supabase Postgres + Auth, an OpenAI-compatible
LLM, Resend for email. One deployable.

```
browser ──► src/app (RSC, Server Actions, route handlers)
                │
                ├─► src/domain   pure: calendar, rulebooks, evaluate, budget, risk, exports
                └─► src/server   server-only: ai, db, email, rate-limit, reminders, channels
                        │
                        ├─► Supabase (RLS)
                        ├─► LLM (12 s cap, mock fallback)
                        └─► Resend (or outbox)
```

Dependency rule: `domain` imports nothing from `server`, Next, React or Supabase. `components` and
`app` may import `domain`. Only `app` server code and `server` import `server`.

## 2. The core idea: facts in, compliance derived

An event is a set of **confirmed facts** (`EventFacts`) plus editable lists (risk items, budget lines,
FAQs, checklist statuses). Compliance is **never stored**:

```
evaluate(facts, { spendGbp, today }) -> { status, requirements[], payment, notices[] }
```

It is a pure function, so the same code runs on the server (first render, `.ics`, reminders) and in the
browser (budget edits flip banners with no round trip). The stored `rules_version` records which
rulebook version a plan was created under.

### Rulebooks
`src/domain/rules/rulebooks/<id>.ts` exports a `Rulebook`: sub-bodies, closure windows, sources, sandbox
presets and `evaluate`. `src/domain/rules/registry.ts` is the only list of universities. Adding a third
university is one module and one registry line; UI pickers, validation schemas and the landing preview
read the registry.

### Calendar
`src/domain/calendar/` holds England & Wales bank holidays (2026–2028, checked against gov.uk) and
working-day arithmetic that takes a rulebook's closure windows. A deadline is "N working days strictly
before the event date", or, where the union publishes weeks or months (Imperial Activity Proposals),
that calendar period before the event moved back to a working day. Dates beyond the bank-holiday table are flagged, not silently computed.

### Status
- `Ready` — no outstanding requirement.
- `Action Required` — at least one requirement not yet approved.
- `Deadline At Risk` — an outstanding requirement is overdue or due within 3 working days.

## 3. Data model

Demo plans and saved events use the same tables. A demo has `is_demo = true` and no society; a check
constraint forbids any other combination.

| Table | Purpose | Anonymous | Member |
| --- | --- | --- | --- |
| `profiles` | id, email, display name (from `auth.users` trigger) | none | self, co-members |
| `societies` | workspace: name, university, sub-body, plan tier | none | read; owner updates |
| `society_members` | user ↔ society with role `owner` / `committee` / `viewer` | none | read; owner manages |
| `society_invites` | hashed token, email, role, expiry | none | owner manages |
| `events` | `content` jsonb (facts, risk items, budget lines, FAQs), `checklist` jsonb, academic year, share slug, `cloned_from` | none (server reads one demo by id) | read; owner/committee write |
| `faq_questions` | unanswered member questions (saved events only) | none | read; owner/committee resolve |
| `reminder_log` | dedupe of sent reminders | none | none (service) |
| `email_outbox` | fallback email store | none | none (service) |
| `rate_limits` | fixed-window counters keyed by HMAC | none | none (service) |
| `ai_telemetry` | provider, model, latency, tokens, outcome | none | none (service) |

RLS is on for every table. Membership checks go through `security definer` helpers in a `private`
schema with a pinned `search_path`, so policies do not recurse. Anonymous users have **no** write
policy anywhere: demo plans are written by the server after validation and rate limiting.

An event's editable lists live in one Zod-validated `content` document rather than child tables: a plan
is always read and saved whole, the lists are small and bounded, and one row means one RLS policy set
to get right. The cost is last-write-wins when two officers edit the same event at once.

Societies are created and joined only through the `create_society` and `accept_invite` RPCs, so there
is no insert policy on `societies` or `society_members`. Column-level grants stop signed-in users
changing `society_id`, `is_demo` or `created_by`. A society always keeps at least one owner (trigger),
so a sole owner must transfer or delete the society before their account can be removed.

`src/server/db/rls.test.ts` loads the migrations into PGlite and proves isolation offline (tenant A
cannot read or write tenant B; anon reads nothing directly; viewers cannot write).

### Clients
- `server/db/session.ts` — cookie-bound client (`@supabase/ssr`) with the user's JWT; RLS applies.
- `server/db/admin.ts` — service-role client for demo writes, the public FAQ read (explicit column
  list), rate limits, outbox, telemetry and cron. Never imported by client components.
- Without Supabase env in non-production, demo plans use an in-memory store so the sandbox, tests and
  E2E run offline. Production without Supabase fails closed.

## 4. Trust boundaries

| Input | Treatment |
| --- | --- |
| Event description / pasted chat | Length-capped, wrapped as data in the prompt, output parsed by a Zod schema; university and sub-body come from the request, never the model |
| Extracted facts | Shown to the user for confirmation; confirmed values win |
| Member question | Length-capped; the answer must pass a grounding guard (any £ amount, date or time in the answer must exist in the facts) or it becomes the "committee needs to confirm" reply |
| Editable tables | Zod-validated on save; rendered as text; CSV export escapes formula prefixes |
| Public endpoints | Rate limited per HMAC'd IP; demo payloads are schema-bounded |
| Cron endpoint | `Authorization: Bearer $CRON_SECRET`, constant-time compare |
| Invites | Random token, only its SHA-256 hash is stored, single use, expiring, bound to the invited email |

Security headers (CSP, frame-ancestors, referrer policy, nosniff) are set in `next.config.mjs`.

## 5. AI

`server/ai/provider.ts` defines `AiProvider.complete(messages, opts)`. Implementations:
- `openai-compatible` — `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` (OpenAI, Nebius Token Factory or
  any compatible endpoint), `AbortController` at 12 s.
- `mock` — deterministic heuristic extraction and keyword FAQ answers. Used when `MOCK_AI=1` or no key
  is configured, and as the **fallback** when the live provider times out or returns invalid JSON.

The model is used for two things only: extracting facts and drafting risk/budget lines from text, and
phrasing FAQ answers from supplied facts. Generated FAQs and the WhatsApp announcement are built
deterministically from confirmed facts so they cannot drift from them.

Telemetry (`provider`, `model`, `latencyMs`, `completionTokens`, `fallback`) is measured per call,
returned to the UI and stored in `ai_telemetry`. Nothing is hardcoded.

## 6. Email and reminders

`server/email/provider.ts` defines `EmailProvider.send(message)`. `resend` is used when
`RESEND_API_KEY` and `EMAIL_FROM` are both set; otherwise `outbox` writes to `email_outbox`. Without
Supabase (local development only) it logs the recipient and subject, never the body or any invite link. Messages are plain text.

`/api/cron/reminders` evaluates every upcoming saved event, finds outstanding requirements due in 7, 3
or 1 days (or overdue), and emails owners and committee once per requirement, deadline and stage (`reminder_log`
unique key).

## 7. Extension seams

- **Third university** — rulebook module + registry line.
- **WhatsApp** — `server/channels/whatsapp.ts` and `/api/webhooks/whatsapp` answer one-to-one
  messages through Meta's official Cloud API. A member sends a plan's link and a question; the reply
  is `answerMemberQuestion` on that stored plan, the same as the web FAQ. The raw body's
  `X-Hub-Signature-256` is checked before anything is parsed, the payload goes through a Zod schema,
  each message id is answered once and each sender is rate limited (both through the hashed
  rate-limit keys, so no phone number is stored). It is off until all four `WHATSAPP_*` values are
  set. There is no bot in group chats: Meta offers none for existing groups, and an unofficial
  linked-device bot risks the number being banned. Another channel (SMS, Linq) needs its own
  signature check and payload mapping, and can reuse `replyTo`.
- **SU triage** — `societies.university_id` + `body_id` are indexed; a staff role and cross-society
  views can be added without changing the events schema.
- **Billing** — `societies.plan` (`free` / `pro`) exists and is not enforced.

## 8. Union processes and tracked requests

`src/domain/processes` is a second pure registry beside the rulebooks. A `ProcessDefinition` is one union
process (room booking, refund, sponsorship agreement): where it is submitted, who submits, the published
lead and response times, steps, watch-outs and sources. `KeyDate` holds the dates the union publishes for
the year. Both are constants; nothing in them comes from a model or a user.

A society tracks an instance of a process as a row in `requests` (process id, title, needed-by date,
status, submitted date, reference, notes). `trackRequest()` derives the rest on every render: the
submit-by date, the date an answer is due, and a state (`on-track`, `due-soon`, `late`, `waiting`,
`chase`, `act`, `done`). None of that is stored. The daily cron calls `runRequestReminders()`, which
claims a row in `request_reminder_log` per request, stage and date before it emails owners and committee.

Society OS never submits. Links out are repository constants, and the pages say who presses submit.

## 9. Union forms and packs

`src/domain/forms` describes a union form question by question: a `FormDefinition` holds the form's
own wording, options and show/hide rules as constants. Three pure functions do the work:

- `visibleFields(def, answers)` — the questions the union's form would show for these answers.
- `checkAnswers(def, answers, { today, calendar })` — required answers still missing, fixed rule
  checks (a room booking starts at least 5 working days out; a sponsorship ends by 31 July), files to
  attach and details to type on the form.
- `copySheet` / `sheetText` — the answers in form order, to copy across.

`cleanAnswers` runs before every save and after every load. It drops unknown fields, answers to
hidden questions, options the form does not offer, uploads, and any field marked `enterOnForm`
(a CID, a phone number, a named person). Those are never stored: `requests.answers` holds only what
survives. A request's `form_id` is trusted only while that form still belongs to its process.

**Prefilled link.** The Committee Admin Form is a Cognito Form, which fills itself in from an `entry`
value in its address. `src/domain/forms/prefill.ts` builds that address from a pack, so the member
opens the union's form with the answers typed in rather than copying each one. It carries only
answers Society OS keeps: never a personal-data field, a file, or an answer to a hidden question.
The form's own field names live in `src/domain/forms/imperial/caf-fields.json`, written by
`node scripts/caf-fields.mjs` from the public form definition (read as text, never run). Questions
are matched to those names by label inside the request type's section, and a test walks every path
through all 12 forms to prove each stored answer has a name. Re-run the script when the weekly source
check reports the form changed and when the Union publishes each year's form. The room picker is a
lookup the link cannot set, and answers too long for a link are listed to copy by hand. The member
still reviews and presses Submit: nothing is sent by Society OS.

**Form helper.** eActivities and SUMS sit behind the College sign-in and offer no usable API, so
`extension/` is a browser add-on (Manifest V3, no build step) that types a pack into the form open in
the member's own signed-in tab. `helperPack(def, answers)` is the pack: the form's wording with the
stored answers, copied from the pack page as JSON. The add-on has no standing access to any site
(`activeTab` and `scripting` only), and Society OS never holds a College password, sign-in code or
session. `extension/fill.js` matches a question to a box by the words printed beside it (label,
group legend, table row, definition list) and types only when exactly one box matches. It never
presses a button, follows a link, submits, types a password, attaches a file or overwrites a
different value, and it reports what it left and why. A pasted pack is untrusted: `extension/pack.js`
accepts only the exact pack shape. `e2e/form-helper.spec.ts` runs it against a page in this
repository. It is checked against the live Committee Admin Form; eActivities and SUMS pages are not
yet checked.

The same `PackBuilder` component runs on the public `/forms/[id]` pages, where nothing leaves the
browser, and in the workspace, where a server action saves the cleaned answers. Neither submits.

## 10. Requests an event needs

`suggestRequests(facts, evaluation)` in `src/domain/processes/event-requests.ts` maps an evaluated
event onto union processes. Rulebook requirement ids are process ids wherever both describe the same
submission, so the rule engine stays the only place that decides what applies. Each suggestion
carries the lead-time case and the needed-by date that make a tracked request land on the plan's own
deadline; a test compares the two. Processes the facts cannot detect (food, alcohol, a minibus) are
returned as questions for the committee.

`requests.event_id` links a request to one of the same society's events; a trigger refuses any other
event and deleting the event keeps the request. Tracking from the event page goes through
`trackEventRequestAction`, which re-derives the suggestion on the server and takes nothing but the
process id from the browser.

## 11. Dated updates from the union

Standing rules (lead times, thresholds, steps) live in `src/domain/processes` and `src/domain/rules`.
What the union announces during the year lives beside them in `src/domain/union-updates`: one JSON
file per union, one entry per announcement.

- Each entry is typed (`launch`, `delay`, `deadline`, `closure`, `reminder`, `info`), names a process
  id or none, and carries the union's own words (`quote`), a link to them and the day they were published.
- Only entries with `status: "approved"` are read. A person approves an entry in a pull request.
- Nothing is deleted. An entry stops applying the day after its last date (four weeks after
  publication when it has no dates), or when a newer approved entry names it in `supersedes`.
- A `deadline` with a window and a due date becomes a cut-off for its process. A cut-off can only move
  a submit-by date earlier than the standing lead time, never later.
- A `closure` with both dates and no process is added to the union's closures, so working-day counts
  leave those days out.
- `RULES_CHECKED_FOR` records the academic year the standing rules were last read against. From
  1 August the process pages say the rules have not been re-checked until that year is changed.

### The newsletter job

`scripts/newsletter.mjs`, run daily by `.github/workflows/newsletter.yml`, reads the Union's public
Mailchimp archive feed. The feed carries every Union mailing list, so only issues that look like the
Committee Newsletter are read. A model turns each new issue into typed items, and code then drops any
item whose quote is not in the issue word for word, or whose dates are not ones the quote names. What
is left is added as `proposed` in a pull request. The newsletter text is never saved; only the
address, title and date of each issue read are kept in `docs/union-newsletters.json`.

## 12. Trade-offs taken

- Demo plans are immutable server-side; anonymous edits live in `localStorage`. This avoids any public
  write path.
- Compliance is derived, not stored, so a rule fix applies to every existing plan. The cost is that old
  plans change when rules change; `rules_version` makes that visible.
- Auth runs entirely server-side (no Supabase keys in the browser), which costs a round trip on sign-in
  but keeps the client bundle free of any key.
- Hackathon leftovers (Fetch.ai agent, Nebius starter, Linq webhook, Merry Shipmas telemetry) are
  removed; the channel seam replaces the webhook.
