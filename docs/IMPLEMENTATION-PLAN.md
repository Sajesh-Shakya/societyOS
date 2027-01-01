# Implementation plan

Sequential PRs against `main`, stacked in this order. Every PR must pass the gate below.

**Gate:** `npm run verify` = typecheck, lint, unit tests, RLS tests, production build. UI PRs also run
`npm run e2e` (Playwright at 1440 px and 390 px, screenshots, zero `console.error` on core pages).

| # | PR | Contents | Status |
| --- | --- | --- | --- |
| 1 | Docs and skills | Living docs, agent skills, `.env.example`, removal of hackathon starter folders | done |
| 2 | Rules and schema | Calendar, rulebook registry (Imperial, Exeter Guild/AU), evaluate, budget and risk maths, multi-tenant schema + RLS, PGlite RLS tests | done |
| 3 | AI, API, exports | AI provider + mock, extraction, grounded FAQ core, CSV/Markdown/ICS exports, rate limiting, demo store, route handlers | done |
| 4 | Public UI | Landing, sandbox, confirmation step, plan workspace, privacy, terms, SEO/OG | planned |
| 5 | Design polish + E2E | Pass with `impeccable` / `web-design-guidelines`, Playwright suite and screenshots | planned |
| 6 | Workspace | Auth, societies, invites and roles, saved events, clone to new year, shareable FAQ page, reminders + email | planned |
| 7 | Launch readiness | CI workflow, security diff review, README deployment checklist | planned |

## Agent skills

Installed into `.agents/skills/` and vendored in this repo. `skills-lock.json` records the source commit
and content hash for each, with two gaps: `impeccable` has no lock entry (the vendored copy is version
4.13.20) and `vercel-composition-patterns` has a content hash but no commit.

| Skill | Source | Used for |
| --- | --- | --- |
| `impeccable` | pbakaus/impeccable | Design critique and polish (PR 5) |
| `vercel-react-best-practices`, `web-design-guidelines`, `vercel-composition-patterns` | vercel-labs/agent-skills | React/Next.js and accessibility review |
| `supabase-postgres-best-practices` | supabase/agent-skills | Schema and RLS |
| `frontend-design`, `webapp-testing` | anthropics/skills | Visual direction, Playwright |
| `resend`, `react-email`, `email-best-practices` | resend/resend-skills | Transactional email |

Skipped:
- `agent-email-inbox`, `resend-cli` (from resend-skills) — not needed for sending reminders.
- `obra/superpowers`, `heydamir/unslop` — optional; overlap with `impeccable` and this plan.
- `cloudflare/security-audit-skill` — high token cost. **Optional, human-approved step before launch.**

Script review notes: `impeccable/scripts/impeccable` is a launcher that downloads a platform binary
from the project's GitHub releases and verifies it against `engine-checksums.txt`; the skill's
Setup step runs it on every use, so using `impeccable` downloads and executes that binary into
`~/.impeccable`. Ask a human first (see `AGENTS.md`), or follow the skill's "Launcher unavailable" path,
which reads the reference files without the binary. Install was run with `--no-hooks`. `webapp-testing/scripts/with_server.py` starts a
local server for Playwright. `resend/references/fetch-all-templates.mjs` reads `RESEND_API_KEY` and
lists templates. Nothing runs at install or build time.

`resend/SKILL.md` suggests installing `agent-email-inbox`; that was skipped on purpose (see above).

## Union process automation (stacked on `main`)

The agent prepares, checks and tracks; a committee member always submits in the union's own system.

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Process registry (32 Imperial processes), key dates, tracked requests with reminders | Built |
| 2 | Committee Admin Form copilot: all 12 request types, missing-answer and rule checks, a copy sheet | Built |
| 3 | Union requests worked out from an event's facts, tracked from the event page and linked to it | Built |
| 4 | Finance copilot: payment route, evidence checks, pay-run timing | Built: `/money` helper, `src/domain/finance`, money note on tracked requests |
| 5 | People and the yearly cycle: summer checklist, coaches, drivers, handover pack | Built: `/year`, the society year page with a handover document, `src/domain/processes/year.ts` |
| 6 | Email intake and source freshness monitor | Built: `/email` and the request form read a pasted Union email (`src/domain/intake`); `scripts/check-sources.mjs` and a weekly workflow flag changed Union pages. Automatic inbound email is not built: it needs a decision on storing email |
| 7 | Dated updates from the Committee Newsletter | Built: `src/domain/union-updates` holds approved announcements and turns dated cut-offs into submit-by dates; `scripts/newsletter.mjs` and a daily workflow propose new ones in a pull request. Needs `LLM_API_KEY` and `LLM_MODEL` as repository secrets to read anything |
| 8 | Society Kanban board, multi-admin profiles, and attendance tracking port | Built: `0010_society_board.sql` (`board_columns`, `board_cards` + RLS), `0011_society_attendance_link.sql` (`attendance_club_id`, `add_society_member_by_email`), `/app/s/[societyId]/board`, `/app/s/[societyId]/attendance/*` (ported from `society-copilot` and restyled to Calm Utility), and cron/sync routes |

Not browser-tested in CI: the signed-in request and pack pages need Supabase, which the Playwright run leaves unset. The same pack builder is browser-tested on the public `/forms/[id]` pages.

## Live checks that need secrets

These cannot run without credentials and are listed in each PR they affect:
- Applying migrations to a hosted Supabase project and signing in through Supabase Auth email.
- A live LLM call (`LLM_API_KEY`).
- A real Resend send (also needs explicit approval).

## Decisions log

- 2026-12-23 — `main` did not exist; created from `feat/society-ops-autopilot` unchanged.
- 2026-12-23 — Bank holidays 2026–2028 confirmed against `gov.uk/bank-holidays.json`.
- 2026-12-23 — Compliance is derived from facts at render time rather than stored.
- 2026-12-23 — Demo plans are immutable on the server; anonymous edits stay in the browser.
- 2026-12-23 — Union requests are prepared and tracked by SocOS and submitted by a committee member. No student logins are held.
- 2026-12-23 — Where the union's own pages disagree (purchase order threshold £200 or £250; budgets "over" or "from" £500), the stricter reading is shown and the difference is stated.
- 2026-12-23 — Form answers are stored without files or personal details. Questions that ask for a CID, phone number or named person are marked `enterOnForm` and typed on the union's form only.
- 2026-12-23 — The Committee Admin Form was transcribed from its public definition on 23 December 2026 and is not fetched at run time. The closed "Spring term repeat weekly" booking type and staff-only fields are left out.
- 2026-12-23 — A working-day deadline counts back from the last working day on or before the date (`workingDayDeadline`). Event plans and tracked requests share it, so a Saturday event's room booking is due the Friday of the week before, not the Monday.
- 2026-12-23 — No new event facts were added for food, alcohol, fundraising, films, minibuses or equipment. They are offered as questions on the event instead, so the extraction schema and stored plans are unchanged.
- 2026-12-23 — A Union email is pasted in and read in the browser by fixed patterns, not a model. It only suggests a status and reference; a committee member checks and saves. The email text is never stored or sent.
- 2026-12-23 — The source checker fetches only the URLs in `docs/union-sources.json`, which a test keeps equal to the pages the processes cite. It compares a fingerprint of each page's text and never rewrites rules itself.
