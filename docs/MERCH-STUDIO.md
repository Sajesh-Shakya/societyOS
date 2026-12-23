# Merch Studio

A merch product for student societies: design a garment, fill a small batch through a group buy, and have it
made by a Sialkot (Pakistan) factory. Code lives in `src/modules/merch/` (see its README for extraction).

## How the business works

- **Small batches.** MOQ is 20 to 50 pieces per campaign (`MERCH_MOQ_MIN` / `MERCH_MOQ_MAX`).
- **Factories work on WhatsApp, email, PDF and Excel.** There is no factory API. The platform produces a tech
  pack PDF, original artwork links, a size CSV and a copy-ready brief, and gives the factory a no-login link.
- **UK merchant of record.** Buyers pay the UK platform by Stripe Checkout in GBP. The platform pays the
  factory by manual transfer (Wise, SWIFT/TT, Payoneer, WorldFirst) and records it. Stripe Connect is not used.
- **50% / 50%.** Deposit on order, balance after pre-dispatch QC is approved. Odd minor units go to the deposit.
- **Sample first** is on by default: a sample is made and approved before the bulk deposit.

## Routes

| Route | Who | What |
| --- | --- | --- |
| `/merch` | Public | Style picker |
| `/merch/studio` | Public | 3D designer with 2D flat fallback; `?style=`, `?d=<code>` to edit |
| `/merch/d/[slug]` | Anyone with link | Saved version, tech pack links, supplier brief |
| `/merch/d/[slug]/techpack` | Anyone with link | Print view (`?v=`, `?unit=cm|in`) |
| `/merch/c/[slug]` | Public | Group-buy page and order form |
| `/merch/c/[slug]/pay` | Buyer | Sandbox checkout (mock mode only, signed link) |
| `/merch/supplier/[token]` | Factory | Quote, QC links, tracking, origin proof, status |
| `/merch/admin` | Admin | Campaigns, ledger, PO, QC approval, payouts, CSV |

API: `/api/merch/designs`, `/designs/[slug]/techpack`, `/designs/[slug]/preview`, `/artwork`, `/artwork/[id]`,
`/campaigns/[slug]/orders`, `/campaigns/[slug]/sizes`, `/webhooks/stripe`, `/mock-pay`, `/supplier/[token]`,
`/admin`, `/admin/session`, `/admin/export`.

## Running it

With no env vars, development uses an in-memory store and sandbox payments. Admin passcode is `merch-dev`.

For production:

1. Apply `supabase/migrations/0100_merch_studio.sql`.
2. Set `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `MERCH_ADMIN_PASSCODE`, `MERCH_SESSION_SECRET`, `MERCH_BASE_URL`.
3. Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`; point a Stripe webhook for
   `checkout.session.completed` and `checkout.session.async_payment_succeeded` at `/api/merch/webhooks/stripe`
   (the second covers delayed payment methods). Leave `MOCK_PAYMENTS` unset.

## Money

All amounts are integer pence (or cents for USD quotes).

- **Buyer price** comes from the campaign's tiers and the paid unit count, computed on the server from database
  rows. The client never sends a price. Buyers who paid at a higher tier are owed the difference when the batch
  reaches a lower break; this is tracked as `price_break_rebates` and refunded manually in Stripe.
- **Batch cap.** An unpaid checkout holds its units for 30 minutes (Stripe sessions expire at the same time), so
  buyers who are mid-payment cannot push a batch past its cap.
- **Ledger** (`merch_ledger_entries`, append-only) per campaign:
  `gross_collected - estimated_stripe_fees - price_break_rebates - supplier_quoted_cost - uk_import_vat_duty_reserve = platform_cut_net`.
- **Import reserve** defaults: 0% customs duty (assumes Pakistan-origin goods with valid UK DCTS proof) and 20%
  import VAT on goods + freight. For DDP quotes the reserve is 0 because the supplier's price includes it.
  Every screen and export that shows these numbers carries:
  *Estimate only — confirm HS codes & origin proof with HMRC/customs broker.*
- **USD quotes** convert at `MERCH_USD_TO_GBP` for the ledger estimate only. Settlement is recorded in the quote currency.

## UK DCTS origin proof

The supplier portal asks for one of: an origin declaration on the commercial invoice, or an unstamped GSP Form A.
The EU REX system is not used for UK imports and is never requested. Treat the 0% duty as an assumption until a
customs broker confirms the commodity code and the proof.

## Supplier pipeline

`quote_requested → quoted → sample_in_progress → sample_qc_uploaded → bulk_deposit_paid → in_production →
pre_dispatch_qc_uploaded → shipped → delivered`

Forward only, one step at a time. Gates: a quote must be accepted; sample QC must be approved before the
deposit; only an admin recording the deposit payout moves to `bulk_deposit_paid`; shipping needs approved
pre-dispatch QC, a recorded balance, tracking and origin proof. Supplier payouts can only be recorded after orders are
closed (so the quantity and amounts are final), and the deposit cannot be recorded below the MOQ. Sample steps are skipped when sample-first is off.

## Security

- **RLS** is enabled and forced on every `merch_*` table with no anon/authenticated policy. Only server code with
  the Supabase secret key reads or writes. Ledger, payment-event, supplier-update and design-version tables are append-only by trigger.
- **Public campaign pages** receive an aggregate projection only: no names, emails or personalisation.
- **Supplier links** are 32 random bytes; only the SHA-256 hash is stored. Links expire (60 days default) and can be
  revoked. The raw link is shown once.
- **Artwork** is limited to SVG/PNG/JPEG/WebP with size caps and content sniffing. Originals are stored untouched and
  served as downloads with `nosniff` and a restrictive CSP. Uploaded SVG is only ever drawn through `<image>`, never inlined.
- **Stripe webhooks** verify the signature on the raw body. Payment events are idempotent on the provider event id,
  and the paid amount must match the server-computed order total.
- **CSV exports** prefix cells starting with `= + - @`, tab or CR with an apostrophe.
- **Rate limits** on design save, artwork upload, order creation and supplier/admin sign-in are per-instance and
  in-memory. Put a shared limiter (for example Upstash) in front for a multi-instance production deploy.

## Known limits

- Garment meshes are procedural, not pattern-accurate. Attach GLB models through the catalogue for production visuals.
- Pantone names are nearest-match approximations from a small built-in table; the tech pack says to match to lab dip.
- Price-break refunds and MOQ-miss refunds are tracked but issued manually in the Stripe dashboard.
- Email uses an in-memory outbox until an email adapter is configured.
- The admin area uses a single shared passcode by default.

## Tests

- `npm test`: pricing tiers, MOQ thresholds, DCTS/VAT math, exact-pence settlement split, schema validation and
  migration, token hashing/expiry, CSV escaping.
- `npm run test:e2e`: customise → save → tech pack PDF; mock checkout fills MOQ and updates the ledger; supplier
  quote and milestone updates. Runs at 1440px and 390px, saves screenshots, fails on any `console.error`.

## Kit designer (hoodie, quarter zip, retro quarter zip)

The first subset of styles has the full kit-designer flow. Other styles keep one layout but share the placement and team-sheet features.

- **Panel layouts:** ten pre-drawn colour-block layouts per style (`LAYOUTS` in `domain/catalogue.ts`). A layout adds bands, a yoke or side panels; each is its own panel in Colours. One data definition drives the 2D flat, the 3D model and the tech pack.
- **Stock colours:** the palette is a stock list with `MS-nn` codes (`STOCK_COLOURS` in `domain/colour.ts`). A custom hex is still allowed and is flagged as dyed to order.
- **Placement:** logos and text can be dragged inside their print zone on the 3D model or the 2D flat, or moved with the align and nudge buttons. The offset is stored in mm and printed on the tech pack.
- **Team sheet:** a text decoration can be set to each person's name or number. The roster (name, number, size, quantity) is typed in or uploaded as CSV, previews per person, and prints as its own tech-pack page. Store only what is printed on the garment: the roster is part of the design the factory sees.

Design configs are now schema version 3; version 2 designs are upgraded on load.
