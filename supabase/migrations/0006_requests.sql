-- Union requests a society is preparing or waiting on (a room booking, a refund, a sponsorship agreement).
-- A committee member always submits in the union's own system: this only records where each one stands.
-- What a process requires, and its dates, are derived from src/domain/processes and never stored.

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  society_id uuid not null references public.societies (id) on delete cascade,
  -- A ProcessDefinition id, e.g. "imperial.room-booking". Checked against the registry by the app.
  process_id text not null check (process_id ~ '^[a-z]+\.[a-z0-9-]{2,60}$'),
  title text not null check (char_length(title) between 1 and 120),
  needed_by date,
  -- A LeadVariant id when one of the union's longer lead times applies. Checked against the registry by the app.
  variant text not null default '' check (variant ~ '^[a-z0-9-]{0,40}$'),
  status text not null default 'preparing'
    check (status in ('preparing', 'submitted', 'changes_requested', 'approved', 'rejected', 'closed')),
  submitted_on date,
  reference text not null default '' check (char_length(reference) <= 80),
  notes text not null default '' check (char_length(notes) <= 2000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint requests_submitted_has_date check ((status = 'preparing') = (submitted_on is null))
);
create index requests_society_id_idx on public.requests (society_id, needed_by);
create index requests_created_by_idx on public.requests (created_by);
create index requests_open_idx on public.requests (status) where status in ('preparing', 'submitted', 'changes_requested');

create trigger requests_touch before update on public.requests
  for each row execute function private.touch_updated_at();

create function private.requests_immutable() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if new.society_id is distinct from old.society_id or new.process_id is distinct from old.process_id then
    raise exception 'society_id and process_id are immutable' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.requests_immutable() from public;
create trigger requests_immutable before update on public.requests
  for each row execute function private.requests_immutable();

-- A request uses a process from its own society's union.
create function private.requests_match_society() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.societies s
    where s.id = new.society_id and split_part(new.process_id, '.', 1) = s.university_id
  ) then
    raise exception 'Request process must belong to the society''s union' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function private.requests_match_society() from public;
create trigger requests_match_society before insert on public.requests
  for each row execute function private.requests_match_society();

-- One reminder per request, stage and date. Service-role only.
create table public.request_reminder_log (
  request_id uuid not null references public.requests (id) on delete cascade,
  stage text not null check (stage in ('7d', '3d', '1d', 'overdue', 'chase')),
  due_date date not null,
  sent_at timestamptz not null default now(),
  primary key (request_id, stage, due_date)
);

revoke all on public.requests, public.request_reminder_log from anon, authenticated;
grant all on public.requests, public.request_reminder_log to service_role;
grant select, delete on public.requests to authenticated;
grant insert (society_id, process_id, title, needed_by, variant, status, submitted_on, reference, notes, created_by)
  on public.requests to authenticated;
grant update (title, needed_by, variant, status, submitted_on, reference, notes) on public.requests to authenticated;

alter table public.requests enable row level security;
alter table public.request_reminder_log enable row level security;

create policy "members read requests" on public.requests for select to authenticated
  using (private.is_member(society_id));
create policy "editors create requests" on public.requests for insert to authenticated
  with check (created_by = (select auth.uid()) and private.has_role(society_id, '{owner,committee}'));
create policy "editors update requests" on public.requests for update to authenticated
  using (private.has_role(society_id, '{owner,committee}'))
  with check (private.has_role(society_id, '{owner,committee}'));
create policy "editors delete requests" on public.requests for delete to authenticated
  using (private.has_role(society_id, '{owner,committee}'));
