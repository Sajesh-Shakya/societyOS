# Merch Studio module

Self-contained merch product: 3D/2D garment designer, group-buy checkout and a Sialkot supplier pipeline.
It shares the Next.js app with the society compliance tool but imports nothing from it.

## Boundaries

| Lives here | Purpose |
| --- | --- |
| `src/modules/merch/domain/` | Pure TypeScript: catalogue, schema + migrations, pricing, ledger, sizing, CSV, tokens, status machine, brief, flats. No I/O. |
| `src/modules/merch/server/` | Persistence (`db.ts`), designs, campaigns, supplier, exports, tech pack + PDF, HTTP helpers. |
| `src/modules/merch/adapters/` | The only seams to the host: auth, payments, email, storage, supplier dispatch, compliance export hook. |
| `src/modules/merch/ui/` | React components (R3F viewer, SVG flats, studio, campaign, supplier portal, admin). |
| `src/app/(merch)/merch/**` | Thin route files under `/merch/**` with their own nested layout. |
| `src/app/api/merch/**` | Thin route handlers under `/api/merch/**`. |
| `supabase/migrations/0100_merch_studio.sql` | Every table is `merch_*`. No foreign keys leave the module. |
| `e2e/merch/`, `playwright.config.ts` | E2E tests. |

Rules:

- Nothing in the module imports `@/lib/*`, `@/components/*` or compliance code such as `university-rules.ts`.
- The host's `src/app/page.tsx`, `layout.tsx` and navigation are not edited. Link to `/merch` from the host if wanted.
- Money is integer minor units (pence / cents). Never floats.
- A saved design version is immutable. Editing creates version n+1; campaigns pin one version.

## Extracting to a standalone site

1. Copy `src/modules/merch/`, `src/app/(merch)/`, `src/app/api/merch/`, `supabase/migrations/0100_merch_studio.sql`, `e2e/merch/` and `playwright.config.ts`.
2. Install: `three @react-three/fiber @react-three/drei pdf-lib stripe zod @supabase/supabase-js`.
3. Keep the `@/modules/*` path alias, and the Tailwind colour tokens used by `ui/shared.ts` (`ink`, `mute`, `line`, `wash`, `accent`, `go`, `warn`, `stop`).
4. Move the route group to the root if the site should live at `/` instead of `/merch`.
5. Swap adapters in one place with `setMerchAdapters({ auth, email, ... })` from `adapters/index.ts`.
6. Set the env vars listed in `.env.example` under "Merch Studio" and edit `BRAND` in `config.ts`.

## Adapters

| Adapter | Default | Swap for |
| --- | --- | --- |
| `auth` | Passcode + signed httpOnly cookie (`MERCH_ADMIN_PASSCODE`) | Supabase Auth, Clerk, SSO |
| `payments` | Stripe Checkout (GBP), or mock when `MOCK_PAYMENTS=true` / no key in dev | Another PSP |
| `email` | In-memory outbox (logs) | Resend, Postmark |
| `storage` | Supabase private bucket, or in-memory | S3, R2 |
| `supplierDispatch` | Manual: WhatsApp and `mailto:` links with the brief | EDI / REST factory API |
| `complianceExportHook` | No-op | Push a cost summary to a union finance system |

## Adding a garment

Add one entry to `domain/catalogue.ts` (panels, zones, tiers, measurement chart, procedural shape). The studio,
flats, pricing, size chart and tech pack read from it. A real model can be attached with the optional `glb`
field; without it the procedural mesh is used.

## Commands

```bash
npm run typecheck && npm run lint && npm test && npm run build
npx playwright install chromium   # once
npm run test:e2e                  # desktop 1440 + mobile 390, screenshots in e2e/screenshots/
```

See `docs/MERCH-STUDIO.md` for the operating model, data model and security notes.
