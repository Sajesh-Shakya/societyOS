-- Society Ops Autopilot: demo-scoped tables (PRD-1 §1). RLS on, policies scoped to is_demo = true.
-- Deliberately NO public INSERT or UPDATE policies (deviation from PRD-1 §1): public writes would let anyone
-- holding the publishable key rewrite a shared plan or attach fake rows (e.g. event_faqs, which the FAQ bot
-- treats as facts). The server writes with the secret key, which bypasses RLS; the public can only SELECT demo rows.
create table if not exists public.event_plans (
  id uuid primary key default gen_random_uuid(),
  university text not null check (university in ('imperial', 'exeter')),
  title text not null,
  summary text not null,
  event_date date,
  headcount int default 15,
  estimated_spend_gbp numeric default 0,
  readiness_status text not null check (readiness_status in ('READY', 'ACTION_REQUIRED')),
  compliance_flags jsonb not null,
  whatsapp_announcement text not null,
  is_demo boolean not null default true,
  created_at timestamptz default now()
);

create table if not exists public.risk_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid references public.event_plans(id) on delete cascade,
  hazard text not null,
  who_harmed text not null,
  initial_score text not null,
  controls text not null,
  residual_score text not null,
  is_demo boolean not null default true
);

create table if not exists public.budget_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid references public.event_plans(id) on delete cascade,
  category text not null,
  description text not null,
  amount_gbp numeric not null,
  item_type text not null check (item_type in ('income', 'expense')),
  payment_route text not null,
  is_demo boolean not null default true
);

create table if not exists public.event_faqs (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid references public.event_plans(id) on delete cascade,
  question_topic text not null,
  answer_text text not null,
  is_demo boolean not null default true
);

create index if not exists risk_items_plan_id_idx on public.risk_items(plan_id);
create index if not exists budget_items_plan_id_idx on public.budget_items(plan_id);
create index if not exists event_faqs_plan_id_idx on public.event_faqs(plan_id);
create index if not exists event_plans_created_at_idx on public.event_plans(created_at desc);

do $$
declare t text;
begin
  foreach t in array array['event_plans', 'risk_items', 'budget_items', 'event_faqs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "demo select" on public.%I', t);
    execute format('drop policy if exists "demo insert" on public.%I', t);
    execute format('drop policy if exists "demo update" on public.%I', t);
    execute format('create policy "demo select" on public.%I for select using (is_demo = true)', t);
  end loop;
end $$;
