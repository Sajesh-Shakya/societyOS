-- Society OS v1 schema: society workspaces, membership-scoped RLS, public demo plans.
--
-- Sits beside the hackathon demo tables until the app stops reading them. Rules of this schema:
--   * RLS is on for every table. Tables with no policies are reachable only with the service-role key.
--   * Anonymous users can SELECT demo events and nothing else. Nobody but the service role writes demos.
--   * Membership checks go through SECURITY DEFINER helpers in `private` so policies never recurse.
--   * Compliance results are not stored: they are derived from `events.content` by src/domain/rules.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

create type public.member_role as enum ('owner', 'committee', 'viewer');

-- ---------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null default '' check (char_length(display_name) <= 80),
  created_at timestamptz not null default now()
);

create table public.societies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  university_id text not null check (char_length(university_id) between 1 and 40),
  body_id text not null check (char_length(body_id) between 1 and 40),
  -- Billing seam: only 'free' exists in v1.
  plan_tier text not null default 'free' check (plan_tier in ('free')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Mirrors the rulebook registry in src/domain/rules. Extend both together.
  constraint societies_known_body check ((university_id, body_id) in (('imperial', 'icu'), ('exeter', 'guild'), ('exeter', 'au')))
);

create table public.society_members (
  society_id uuid not null references public.societies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null,
  created_at timestamptz not null default now(),
  primary key (society_id, user_id)
);
create index society_members_user_id_idx on public.society_members (user_id);

create table public.society_invites (
  id uuid primary key default gen_random_uuid(),
  society_id uuid not null references public.societies (id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) between 3 and 254),
  role public.member_role not null,
  -- SHA-256 hex of the emailed token. The token itself is never stored.
  token_hash text not null unique check (char_length(token_hash) = 64),
  invited_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  constraint society_invites_short_lived check (expires_at <= created_at + interval '14 days')
);
create index society_invites_society_id_idx on public.society_invites (society_id);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references public.societies (id) on delete cascade,
  is_demo boolean not null default false,
  university_id text not null check (char_length(university_id) between 1 and 40),
  body_id text not null check (char_length(body_id) between 1 and 40),
  title text not null check (char_length(title) between 1 and 120),
  event_date date,
  academic_year text not null check (academic_year ~ '^\d{4}/\d{2}$'),
  -- PlanContent (facts, riskItems, budgetItems, faqItems), validated by Zod before every write.
  -- The app also parses it on every read, because committee members can write this column directly.
  content jsonb not null check (
    jsonb_typeof(content) = 'object' and pg_column_size(content) < 262144
    and content ?& array['facts', 'riskItems', 'budgetItems', 'faqItems']
  ),
  -- { [requirementId]: { ownerRole, status, notes } }
  checklist jsonb not null default '{}'::jsonb
    check (jsonb_typeof(checklist) = 'object' and pg_column_size(checklist) < 65536),
  -- Unguessable slug for the read-only member FAQ page. Null means not shared.
  share_slug text unique check (share_slug is null or share_slug ~ '^[A-Za-z0-9_-]{16,64}$'),
  cloned_from uuid references public.events (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A demo belongs to nobody; a saved event always belongs to a society.
  constraint events_demo_xor_society check ((is_demo and society_id is null) or (not is_demo and society_id is not null)),
  constraint events_demo_not_shared check (not is_demo or share_slug is null),
  constraint events_known_body check ((university_id, body_id) in (('imperial', 'icu'), ('exeter', 'guild'), ('exeter', 'au')))
);
create index events_society_id_idx on public.events (society_id, event_date);
create index events_upcoming_idx on public.events (event_date) where not is_demo;
create index events_demo_created_idx on public.events (created_at) where is_demo;

-- Member questions the FAQ could not answer from the event facts. Question text only: no sender identity.
create table public.faq_questions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  question text not null check (char_length(question) between 1 and 500),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index faq_questions_event_id_idx on public.faq_questions (event_id, created_at desc);

-- Service-role only below this line -------------------------------------------------------------

create table public.reminder_log (
  event_id uuid not null references public.events (id) on delete cascade,
  requirement_id text not null,
  stage text not null check (stage in ('7d', '3d', '1d', 'overdue')),
  sent_at timestamptz not null default now(),
  primary key (event_id, requirement_id, stage)
);

create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  to_email text not null,
  subject text not null,
  body_text text not null,
  kind text not null,
  created_at timestamptz not null default now()
);

create table public.rate_limits (
  -- HMAC of scope + client address. Never a raw IP.
  key text not null,
  window_start timestamptz not null,
  count int not null default 1,
  primary key (key, window_start)
);

create table public.ai_telemetry (
  id bigint generated always as identity primary key,
  task text not null,
  provider text not null,
  model text not null,
  latency_ms int not null,
  completion_tokens int,
  outcome text not null check (outcome in ('ok', 'fallback_timeout', 'fallback_invalid', 'fallback_error', 'mock')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------------------

create function private.is_member(target uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.society_members m
    where m.society_id = target and m.user_id = (select auth.uid())
  );
$$;

create function private.has_role(target uuid, allowed public.member_role[]) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.society_members m
    where m.society_id = target and m.user_id = (select auth.uid()) and m.role = any (allowed)
  );
$$;

create function private.shares_society(other uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.society_members mine
    join public.society_members theirs on theirs.society_id = mine.society_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = other
  );
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;

create function private.touch_updated_at() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger events_touch before update on public.events
  for each row execute function private.touch_updated_at();

-- Rows that pin an event to its tenant cannot be changed after insert.
create function private.events_immutable() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if new.society_id is distinct from old.society_id or new.is_demo is distinct from old.is_demo then
    raise exception 'society_id and is_demo are immutable' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger events_immutable before update on public.events
  for each row execute function private.events_immutable();

-- A clone may only point at an event in the same society, so the foreign key cannot be used to probe
-- whether an event id exists in someone else's workspace.
create function private.events_clone_same_society() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if new.cloned_from is not null and not exists (
    select 1 from public.events e where e.id = new.cloned_from and e.society_id = new.society_id
  ) then
    raise exception 'cloned_from must reference an event in the same society' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger events_clone_same_society before insert on public.events
  for each row execute function private.events_clone_same_society();

-- A saved event always uses its society's rulebook.
create function private.events_match_society() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if new.society_id is not null and not exists (
    select 1 from public.societies s
    where s.id = new.society_id and s.university_id = new.university_id and s.body_id = new.body_id
  ) then
    raise exception 'Event university and body must match its society' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger events_match_society before insert on public.events
  for each row execute function private.events_match_society();

create function private.keep_one_owner() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  -- Serialises membership changes per society, so two owners leaving at once cannot both pass.
  perform 1 from public.societies s where s.id = old.society_id for update;
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner')
     -- Deleting the whole society cascades here; allow it.
     and exists (select 1 from public.societies s where s.id = old.society_id)
     and not exists (
       select 1 from public.society_members m
       where m.society_id = old.society_id and m.role = 'owner' and m.user_id <> old.user_id
     ) then
    raise exception 'A society must keep at least one owner' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.society_id <> old.society_id or new.user_id <> old.user_id then
    raise exception 'Membership rows cannot be moved' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger society_members_keep_owner before update or delete on public.society_members
  for each row execute function private.keep_one_owner();

create function private.handle_new_user() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email) values (new.id, lower(coalesce(new.email, '')))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------------------------------
-- RPCs (the only way to create a society or join one)
-- ---------------------------------------------------------------------------------------------------

create function public.create_society(p_name text, p_university_id text, p_body_id text) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Sign in to create a society' using errcode = '42501';
  end if;
  if (select count(*) from public.society_members m where m.user_id = v_user and m.role = 'owner') >= 10 then
    raise exception 'Society limit reached' using errcode = '23514';
  end if;
  insert into public.societies (name, university_id, body_id, created_by)
    values (btrim(p_name), p_university_id, p_body_id, v_user) returning id into v_id;
  insert into public.society_members (society_id, user_id, role) values (v_id, v_user, 'owner');
  return v_id;
end $$;

-- Accepts an invite for the signed-in user. The invite must be unused, unexpired and addressed to them.
create function public.accept_invite(p_token text) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_email text;
  v_invite public.society_invites%rowtype;
begin
  if v_user is null then
    raise exception 'Sign in to accept an invite' using errcode = '42501';
  end if;
  select lower(u.email) into v_email from auth.users u where u.id = v_user;
  select * into v_invite from public.society_invites i
    where i.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    for update;
  if not found or v_invite.accepted_at is not null or v_invite.expires_at <= now()
     or v_invite.email is distinct from v_email
     -- An invite is only as good as its sender: it dies when they stop being an owner.
     or not exists (
       select 1 from public.society_members m
       where m.society_id = v_invite.society_id and m.user_id = v_invite.invited_by and m.role = 'owner'
     ) then
    -- One message for every failure so the endpoint does not reveal which invites exist.
    raise exception 'Invite is invalid or has expired' using errcode = '22023';
  end if;
  insert into public.society_members (society_id, user_id, role)
    values (v_invite.society_id, v_user, v_invite.role)
    -- An existing member is only ever moved up ('owner' < 'committee' < 'viewer' in enum order).
    on conflict (society_id, user_id) do update set role = excluded.role
      where excluded.role < public.society_members.role;
  update public.society_invites set accepted_at = now() where id = v_invite.id;
  return v_invite.society_id;
end $$;

-- Fixed-window counter. Returns true while the caller is within the limit.
create function public.take_rate_limit(p_key text, p_window_seconds int, p_max int) returns boolean
  language plpgsql set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count int;
begin
  insert into public.rate_limits (key, window_start) values (p_key, v_window)
    on conflict (key, window_start) do update set count = public.rate_limits.count + 1
    returning count into v_count;
  return v_count <= p_max;
end $$;

revoke all on function public.create_society(text, text, text) from public, anon;
revoke all on function public.accept_invite(text) from public, anon;
revoke all on function public.take_rate_limit(text, int, int) from public, anon, authenticated;
grant execute on function public.create_society(text, text, text) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.take_rate_limit(text, int, int) to service_role;

-- ---------------------------------------------------------------------------------------------------
-- Grants and RLS
-- ---------------------------------------------------------------------------------------------------

-- Only the tables created here: the legacy demo tables keep their grants until they are dropped.
revoke all on public.profiles, public.societies, public.society_members, public.society_invites, public.events,
  public.faq_questions, public.reminder_log, public.email_outbox, public.rate_limits, public.ai_telemetry
  from anon, authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

grant select on public.profiles, public.societies, public.society_members, public.society_invites,
  public.faq_questions to authenticated;
grant update (display_name) on public.profiles to authenticated;
-- The union and sub-body are fixed at creation: saved events are evaluated against them.
grant update (name) on public.societies to authenticated;
grant delete on public.societies to authenticated;
grant update (role), delete on public.society_members to authenticated;
grant insert (society_id, email, role, token_hash, invited_by, expires_at), delete on public.society_invites
  to authenticated;
grant select, delete on public.events to authenticated;
grant insert (society_id, university_id, body_id, title, event_date, academic_year, content, checklist,
  share_slug, cloned_from, created_by) on public.events to authenticated;
grant update (title, event_date, academic_year, content, checklist, share_slug) on public.events to authenticated;
grant update (resolved_at), delete on public.faq_questions to authenticated;

alter table public.profiles enable row level security;
alter table public.societies enable row level security;
alter table public.society_members enable row level security;
alter table public.society_invites enable row level security;
alter table public.events enable row level security;
alter table public.faq_questions enable row level security;
alter table public.reminder_log enable row level security;
alter table public.email_outbox enable row level security;
alter table public.rate_limits enable row level security;
alter table public.ai_telemetry enable row level security;

create policy "read own or co-member profile" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_society(id));
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "members read society" on public.societies for select to authenticated
  using (private.is_member(id));
create policy "owners update society" on public.societies for update to authenticated
  using (private.has_role(id, '{owner}')) with check (private.has_role(id, '{owner}'));
create policy "owners delete society" on public.societies for delete to authenticated
  using (private.has_role(id, '{owner}'));

create policy "members read membership" on public.society_members for select to authenticated
  using (private.is_member(society_id));
create policy "owners change roles" on public.society_members for update to authenticated
  using (private.has_role(society_id, '{owner}')) with check (private.has_role(society_id, '{owner}'));
create policy "owners remove members, anyone leaves" on public.society_members for delete to authenticated
  using (private.has_role(society_id, '{owner}') or user_id = (select auth.uid()));

create policy "owners read invites" on public.society_invites for select to authenticated
  using (private.has_role(society_id, '{owner}'));
create policy "owners create invites" on public.society_invites for insert to authenticated
  with check (private.has_role(society_id, '{owner}') and invited_by = (select auth.uid()));
create policy "owners revoke invites" on public.society_invites for delete to authenticated
  using (private.has_role(society_id, '{owner}'));

-- Demo events have no client policy: the server reads one by id with the service role, so the
-- publishable key cannot list them.
create policy "members read events" on public.events for select to authenticated
  using (society_id is not null and private.is_member(society_id));
create policy "editors create events" on public.events for insert to authenticated
  with check (
    not is_demo and society_id is not null and created_by = (select auth.uid())
    and private.has_role(society_id, '{owner,committee}')
  );
create policy "editors update events" on public.events for update to authenticated
  using (not is_demo and private.has_role(society_id, '{owner,committee}'))
  with check (not is_demo and private.has_role(society_id, '{owner,committee}'));
create policy "editors delete events" on public.events for delete to authenticated
  using (not is_demo and private.has_role(society_id, '{owner,committee}'));

create policy "members read unanswered questions" on public.faq_questions for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and private.is_member(e.society_id)));
create policy "editors resolve questions" on public.faq_questions for update to authenticated
  using (exists (
    select 1 from public.events e where e.id = event_id and private.has_role(e.society_id, '{owner,committee}')
  ))
  with check (exists (
    select 1 from public.events e where e.id = event_id and private.has_role(e.society_id, '{owner,committee}')
  ));
create policy "editors delete questions" on public.faq_questions for delete to authenticated
  using (exists (
    select 1 from public.events e where e.id = event_id and private.has_role(e.society_id, '{owner,committee}')
  ));
