-- Merch Studio (src/modules/merch): standalone, additive schema. Every table is prefixed merch_ and has
-- NO foreign keys to any non-merch table, so this file can be lifted into a separate project unchanged.
--
-- Security model: RLS is enabled on every table with NO policies. The publishable/anon key can therefore
-- read and write nothing (no public PII on /merch/c/[slug], admin-only ledger and payouts). The Next.js
-- server uses the service-role key, which bypasses RLS, and projects only safe columns to public pages.

create table if not exists public.merch_designs (
  id uuid primary key,
  slug text not null unique,
  name text not null,
  style_id text not null,
  edit_key_hash text not null,
  latest_version int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.merch_design_versions (
  id uuid primary key,
  design_id uuid not null references public.merch_designs(id) on delete restrict,
  version int not null check (version > 0),
  schema_version int not null,
  config jsonb not null,
  preview_front_path text,
  preview_back_path text,
  created_at timestamptz not null default now(),
  unique (design_id, version)
);

create table if not exists public.merch_artwork (
  id uuid primary key,
  storage_path text not null unique,
  original_filename text not null,
  mime text not null check (mime in ('image/png', 'image/jpeg', 'image/webp', 'image/svg+xml')),
  bytes int not null check (bytes > 0),
  sha256 text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.merch_campaigns (
  id uuid primary key,
  slug text not null unique,
  design_id uuid not null references public.merch_designs(id) on delete restrict,
  design_version_id uuid not null references public.merch_design_versions(id) on delete restrict,
  title text not null,
  society_name text not null,
  moq int not null check (moq > 0),
  max_units int not null check (max_units >= moq),
  closes_at timestamptz not null,
  sample_first boolean not null default false,
  price_tiers jsonb not null,
  status text not null default 'live' check (status in ('live', 'closed', 'cancelled')),
  pipeline_status text not null default 'quote_requested' check (pipeline_status in (
    'quote_requested', 'quoted', 'sample_in_progress', 'sample_qc_uploaded', 'bulk_deposit_paid',
    'in_production', 'pre_dispatch_qc_uploaded', 'shipped', 'delivered')),
  po_reference text unique,
  accepted_quote_id uuid,
  sample_qc_approved_at timestamptz,
  pre_dispatch_qc_approved_at timestamptz,
  created_at timestamptz not null default now()
);

-- Buyer PII (name, email) lives only here and is never selected for public pages.
create table if not exists public.merch_orders (
  id uuid primary key,
  campaign_id uuid not null references public.merch_campaigns(id) on delete restrict,
  ref text not null,
  buyer_name text not null,
  buyer_email text not null,
  size text not null check (size in ('XS', 'S', 'M', 'L', 'XL', 'XXL')),
  qty int not null check (qty between 1 and 5),
  sleeve_initials text not null default '',
  back_name text not null default '',
  unit_price_pence int not null check (unit_price_pence > 0),
  total_pence int not null check (total_pence = unit_price_pence * qty),
  status text not null default 'pending' check (status in ('pending', 'paid', 'cancelled')),
  payment_provider text,
  payment_ref text,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

-- Webhook idempotency: the handler inserts the provider event id first; a unique violation means "already handled".
create table if not exists public.merch_payment_events (
  event_id text primary key,
  provider text not null,
  order_id uuid not null references public.merch_orders(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.merch_ledger_entries (
  id uuid primary key,
  campaign_id uuid not null references public.merch_campaigns(id) on delete restrict,
  order_id uuid references public.merch_orders(id) on delete restrict,
  kind text not null check (kind in ('gross_collected', 'estimated_stripe_fees', 'supplier_quoted_cost',
    'uk_import_vat_duty_reserve', 'supplier_payout', 'platform_cut_net')),
  amount_pence int not null,
  memo text not null default '',
  created_at timestamptz not null default now()
);

-- Only the SHA-256 hash of a supplier portal token is stored; the raw token is shown once.
create table if not exists public.merch_supplier_links (
  id uuid primary key,
  campaign_id uuid not null references public.merch_campaigns(id) on delete restrict,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  label text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.merch_supplier_updates (
  id uuid primary key,
  campaign_id uuid not null references public.merch_campaigns(id) on delete restrict,
  link_id uuid references public.merch_supplier_links(id) on delete restrict,
  actor text not null check (actor in ('supplier', 'admin')),
  kind text not null check (kind in ('quote', 'qc_media', 'tracking', 'origin_proof', 'status')),
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.merch_payouts (
  id uuid primary key,
  campaign_id uuid not null references public.merch_campaigns(id) on delete restrict,
  stage text not null check (stage in ('deposit', 'balance')),
  amount_minor int not null check (amount_minor >= 0),
  currency text not null check (currency in ('GBP', 'USD')),
  method text not null check (method in ('wise', 'swift_tt', 'payoneer', 'worldfirst')),
  reference text not null,
  paid_on date not null,
  created_at timestamptz not null default now(),
  unique (campaign_id, stage)
);

create index if not exists merch_design_versions_design_idx on public.merch_design_versions(design_id);
create index if not exists merch_orders_campaign_status_idx on public.merch_orders(campaign_id, status);
create index if not exists merch_ledger_campaign_idx on public.merch_ledger_entries(campaign_id);
-- One entry of each kind per order, so concurrent webhook redeliveries cannot double-post revenue or fees.
create unique index if not exists merch_ledger_order_kind_uidx on public.merch_ledger_entries(order_id, kind) where order_id is not null;
create index if not exists merch_supplier_updates_campaign_idx on public.merch_supplier_updates(campaign_id);
create index if not exists merch_supplier_links_campaign_idx on public.merch_supplier_links(campaign_id);

-- Append-only tables: saved design versions, the ledger, payment events, supplier updates, payouts, artwork.
create or replace function public.merch_block_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% is append-only', tg_table_name;
end $$;

do $$
declare t text;
begin
  foreach t in array array['merch_design_versions', 'merch_ledger_entries', 'merch_payment_events',
                           'merch_supplier_updates', 'merch_payouts', 'merch_artwork'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_immutable', t);
    execute format('create trigger %I before update or delete on public.%I for each row execute function public.merch_block_mutation()', t || '_immutable', t);
  end loop;

  foreach t in array array['merch_designs', 'merch_design_versions', 'merch_artwork', 'merch_campaigns', 'merch_orders',
                           'merch_payment_events', 'merch_ledger_entries', 'merch_supplier_links',
                           'merch_supplier_updates', 'merch_payouts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Private bucket for original artwork and preview snapshots. Files are only served through /api/merch routes.
insert into storage.buckets (id, name, public)
values ('merch-artwork', 'merch-artwork', false)
on conflict (id) do nothing;
