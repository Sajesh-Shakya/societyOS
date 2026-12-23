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

A full deployment checklist lands with the launch-readiness PR.

Society OS is not legal advice and is not affiliated with Imperial College Union, the University of
Exeter Students' Guild or Exeter Athletic Union. Always confirm requirements with your union.
