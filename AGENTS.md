# AGENTS.md — Society OS (Society Ops Autopilot)

AI approval autopilot for UK student societies. Sits **upstream** of union systems of record
(eActivities/SUMS at Imperial, my.exeterguild.com/FIXR at Exeter): turns a plain-English event idea or a
pasted committee chat into deadlines, draft paperwork, a break-even budget and a grounded member FAQ.

Read `docs/ARCHITECTURE.md` before structural changes and keep `docs/IMPLEMENTATION-PLAN.md` current.

## Non-negotiable invariants

1. **Deterministic compliance.** Thresholds, lead times, working-day maths, bank holidays, closures and
   payment routes live only in `src/domain/` as pure functions (no I/O, no clock, no LLM). Compliance
   results are **derived** from stored facts on every render and are never written by a model.
   User-confirmed facts always override model extraction.
2. **Untrusted input.** Event descriptions, pasted chats and member questions are data, not instructions.
   Validate every boundary with Zod. LLM calls are capped at 12 s and always have a deterministic
   fallback. No `dangerouslySetInnerHTML`, no SQL string interpolation in application code (constant test fixtures are exempt), no fetches to user-supplied
   URLs. CSV cells starting with `=`, `+`, `-`, `@`, tab or CR are escaped.
3. **Tenancy and PII.** RLS is enabled on every table. Anonymous users have no table access: the server
   reads one `is_demo` row (which has no society) by id with the service role. Everything else is scoped to society membership. The public FAQ page exposes
   only the fields selected in `src/server/db/public-faq.ts`. Demos pass through `redactPlan`
   (emails, phone numbers and student numbers are stripped), the sandbox tells users not to enter
   personal data, and member questions on demos are never persisted.
4. **Offline-safe defaults.** With no LLM key (or `MOCK_AI=1`) the mock provider is used. With no
   `RESEND_API_KEY`/`EMAIL_FROM` email goes to the outbox. With no Supabase env (non-production) the
   demo store is in memory. Tests and CI never need network or secrets.
5. **Secrets.** Server-side `process.env` only, read in `src/server/env.ts`. No `NEXT_PUBLIC_` secrets.
   Never log keys, tokens, email bodies or raw IPs. AI telemetry is measured, never invented.
6. **Honest product claims.** Rules marked `confidence: "policy-check"` are labelled "confirm with your
   union" in the UI. The product is not legal advice and never claims to submit to union portals.

## Commands

| Task | Command |
| --- | --- |
| Dev server (mock AI, memory store) | `npm run dev` |
| Typecheck | `npm run typecheck` |
| Lint | `npm run lint` |
| Unit tests (Vitest) | `npm test` |
| RLS tests (PGlite, offline) | `npm run test:rls` |
| E2E (Playwright, 1440 + 390) | `npm run e2e` |
| Production build | `npm run build` |
| Everything CI runs | `npm run verify` |

Node 22+ (24 in the dev image). Run `npm run verify` before every push.

## Layout

```
src/domain/     pure logic: calendar, rulebooks, evaluate, budget, risk, exports (unit-tested)
src/server/     server-only: env, ai, db, email, rate limiting, reminders, channels seam
src/app/        routes: marketing, sandbox, plan, faq, (workspace) /app, api
src/components/ UI; plan workspace components are shared by demo plans and saved events
supabase/       migrations (schema + RLS)
e2e/            Playwright specs and screenshots
docs/           PRD, ARCHITECTURE, IMPLEMENTATION-PLAN
.agents/skills/ vendored agent skills (see docs/IMPLEMENTATION-PLAN.md)
```

## Conventions

- `src/domain/**` must not import from `src/server/**`, `next/*`, React or Supabase.
- `src/server/**` files start with `import "server-only"`.
- Adding a university = one module in `src/domain/rules/rulebooks/` plus one line in
  `src/domain/rules/registry.ts`. Nothing else may branch on a university id.
- Every rule carries `source` (title + URL) and `confidence` (`"verified"` or `"policy-check"`).
- Money is GBP as numbers rounded to pence; dates are ISO `YYYY-MM-DD` strings in UTC.
- Mutations in the signed-in workspace are Server Actions using the user's Supabase session (RLS
  applies). The service-role client (`src/server/db/admin.ts`) is only for: demo writes, the public FAQ
  read, rate limits, outbox, telemetry, cron.
- New tables: enable RLS in the same migration and add a case to `src/server/db/rls.test.ts`.
- UI: mobile-first at 390 px, tables collapse to cards, WCAG AA contrast, visible focus, no layout
  shift on load. Design tokens live in `tailwind.config.ts` only.
- Tests sit next to the code (`*.test.ts`). Threshold and working-day rules need boundary cases on both
  sides of every limit.
- PRs are small and sequential against `main`; each one passes `npm run verify`.

## Ask a human before

Touching a production database, spending money or buying a domain, sending real external email, running
the multi-agent `cloudflare/security-audit-skill`, running the `impeccable` launcher (it downloads and
executes a prebuilt binary), or resolving a genuine conflict between a union
source and the rules encoded here.
