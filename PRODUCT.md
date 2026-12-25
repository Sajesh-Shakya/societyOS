# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Committee members of UK student societies at Imperial College Union and the University of Exeter Students' Guild: a Chair who owns an event and needs to know what to file and by when, a Treasurer who needs a break-even budget and the right payment route, and a Secretary or trip officer who writes the risk assessment. They work on a laptop between lectures and on a phone in a committee chat. Members read the FAQ page. Next year's committee inherits and clones events.

## Product Purpose

Describe an event in plain English and get every union approval it needs, the last working day to submit each one, a risk assessment, a budget and a member FAQ. Success is a committee that files the right forms on time without having learned the union's rules first.

## Positioning

An upstream layer, not a system of record. Thresholds, lead times and dates come from a versioned rulebook per union written in code and labelled verified or to-confirm; AI only reads the description. SocOS never submits to a union portal; it prepares copy-ready drafts and says where to file them.

## Operating Context

Sits before eActivities and SUMS (Imperial), the Guild website and FIXR (Exeter). WhatsApp stays where members ask questions. Outputs leave as copied text, CSV, Markdown, PDF and .ics files.

## Capabilities and Constraints

- Public sandbox with no login: `/`, `/sandbox`, `/plan/[id]` must load signed out. Demo plans are public links and carry no personal data.
- Plan workspace: readiness status, deadlines, risk assessment, budget, member FAQ, exports.
- Union process registry, event requests and submission packs, money helper, committee year, Union email reader.
- Signed-in society workspace: saved events, roles, invites, handover cloning, reminders.
- Merch Studio: 3D garment designer, group-buy campaigns, supplier portal, admin ledger.
- Terminology follows each union's own words (Activity Proposal, Event Budget, Purchase Order, FIXR).

## Brand Commitments

Name: SocOS. Voice: plain, direct, British English; says what to do and by when; never claims affiliation with a union. Calm utility on work screens and an editorial landing page; see DESIGN.md (user direction, December 2026).

## Evidence on Hand

Live rule engine output for worked examples (`src/domain/rules`), union source references in `docs/PRD.md` and `docs/union-sources.json`. No testimonials, customer logos or usage numbers exist; none may be invented.

## Product Principles

- Deterministic rules first; AI never decides a threshold or a date.
- Ask rather than guess when a fact is missing.
- The union's systems stay the record.
- Plans carry facts about events, not people.

## Accessibility & Inclusion

Browser tests run axe checks at 1440px and 390px; keep them passing. Reduced motion is respected.
