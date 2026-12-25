# Society OS

**AI approval autopilot for UK student societies.**

Society OS sits upstream of your union's systems (eActivities and SUMS at Imperial, my.exeterguild.com
and FIXR at Exeter). Describe an event or paste a committee chat and it works out which approvals you
need, by when, with a draft risk assessment, a break-even budget and a member FAQ grounded in the
event's facts. Compliance rules are plain code, not model output.

## Quick start

```bash
npm install
cp .env.example .env.local   # optional once the AI provider PR is merged, see below
npm run dev                  # http://localhost:3000
```

Running offline with empty values (mock AI, in-memory plans) arrives with the AI provider PR (PR 3 in
[`docs/IMPLEMENTATION-PLAN.md`](./docs/IMPLEMENTATION-PLAN.md)). Until then the existing code still reads
`NEBIUS_API_KEY`, `NEBIUS_MODEL_ID` and `LINQ_*`, which the new template no longer lists.

## Docs

- [`AGENTS.md`](./AGENTS.md) — invariants, commands, conventions
- [`docs/PRD.md`](./docs/PRD.md) — scope, personas, encoded rules, acceptance criteria
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — data model, RLS, trust boundaries, seams
- [`docs/IMPLEMENTATION-PLAN.md`](./docs/IMPLEMENTATION-PLAN.md) — PR plan and verification gates

## Checks

```bash
npm run verify   # typecheck, lint, unit + RLS tests, production build
npm run e2e      # Playwright at 1440px and 390px (first run: npx playwright install chromium)
```

CI runs both on every pull request.

## Deployment checklist

1. **Supabase project.** Apply `supabase/migrations` in order (`supabase link`, then `supabase db push`).
2. **Supabase Auth → URL configuration.** Set the Site URL to your domain and add
   `https://<your-domain>/auth/confirm` to the redirect URLs. Sign-in is by emailed link only.
3. **Supabase Auth → SMTP.** Configure custom SMTP before launch. The built-in sender is limited to a
   few emails an hour and is not meant for production.
4. **Vercel environment variables** (see [`.env.example`](./.env.example)):

   | Variable | Needed for |
   | --- | --- |
   | `NEXT_PUBLIC_SITE_URL` | Links in emails, share links, sign-in redirects. Must be the public origin. |
   | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Sign-in and workspaces |
   | `SUPABASE_SECRET_KEY` | Sandbox plans, rate limits, reminders. Server only; never prefix with `NEXT_PUBLIC_`. |
   | `HASH_SECRET` | Rate-limit keys. A long random string. |
   | `CRON_SECRET` | Authorises the daily reminder job. Vercel Cron sends it automatically. |
   | `RESEND_API_KEY`, `EMAIL_FROM` | Invite and reminder email. Without them messages are queued in `email_outbox` and not sent. |
   | `LLM_*` | Optional. Without a model (or with `MOCK_AI=1`) extraction uses the built-in parser. |
   | `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` | Optional. One-to-one WhatsApp answers about a plan. In Meta for Developers set the webhook to `https://<your-domain>/api/webhooks/whatsapp` with the same verify token and subscribe to `messages`. |

5. **Resend.** Verify the sending domain (SPF and DKIM) and use an address on it for `EMAIL_FROM`.
6. **Cron.** [`vercel.json`](./vercel.json) schedules `/api/cron/reminders` daily at 07:00 UTC. Check
   the first run in the Vercel dashboard.
7. **Keep-alive (free Supabase plan only).** A free project is paused after 7 days without database
   activity. Add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` as GitHub Actions repository secrets and
   [`keepalive.yml`](./.github/workflows/keepalive.yml) runs one query every 3 days. GitHub only runs
   scheduled workflows from the default branch.
8. **Smoke test in production.** Build a sandbox plan, sign in, create a society, save an event,
   invite a second address and accept the invite.
9. **Rules.** Re-check the encoded rules against the union pages listed in
   [`docs/PRD.md`](./docs/PRD.md) at the start of each academic year, and add the new year's closure
   dates and bank holidays.

Society OS is not legal advice and is not affiliated with Imperial College Union, the University of
Exeter Students' Guild or Exeter Athletic Union. Always confirm requirements with your union.
