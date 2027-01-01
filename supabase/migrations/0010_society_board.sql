-- Trello-style Kanban board per society: columns and cards, scoped by society membership.
-- Members read; owners (admins) and committee edit; viewers are read-only.

create table public.board_columns (
  id uuid primary key default gen_random_uuid(),
  society_id uuid not null references public.societies (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  position int not null default 0 check (position >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index board_columns_society_pos_idx on public.board_columns (society_id, position);

create table public.board_cards (
  id uuid primary key default gen_random_uuid(),
  society_id uuid not null references public.societies (id) on delete cascade,
  column_id uuid not null references public.board_columns (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 140),
  description text not null default '' check (char_length(description) <= 4000),
  position int not null default 0 check (position >= 0),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  labels text[] not null default '{}'::text[] check (cardinality(labels) <= 8),
  assignee_id uuid references auth.users (id) on delete set null,
  due_date date,
  event_id uuid references public.events (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index board_cards_society_col_pos_idx on public.board_cards (society_id, column_id, position);
create index board_cards_assignee_idx on public.board_cards (assignee_id) where assignee_id is not null;
create index board_cards_event_idx on public.board_cards (event_id) where event_id is not null;

create trigger board_columns_touch before update on public.board_columns
  for each row execute function private.touch_updated_at();
create trigger board_cards_touch before update on public.board_cards
  for each row execute function private.touch_updated_at();

create function private.board_immutable_society() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if new.society_id is distinct from old.society_id then
    raise exception 'society_id is immutable' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.board_immutable_society() from public;

create trigger board_columns_immutable before update on public.board_columns
  for each row execute function private.board_immutable_society();
create trigger board_cards_immutable before update on public.board_cards
  for each row execute function private.board_immutable_society();

-- A card's column, optional linked event, and optional assignee must all belong to the same society.
create function private.board_cards_same_society() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.board_columns c where c.id = new.column_id and c.society_id = new.society_id
  ) then
    raise exception 'Card column must belong to the same society' using errcode = '42501';
  end if;
  if new.event_id is not null and not exists (
    select 1 from public.events e where e.id = new.event_id and e.society_id = new.society_id
  ) then
    raise exception 'Card event must belong to the same society' using errcode = '42501';
  end if;
  if new.assignee_id is not null and not exists (
    select 1 from public.society_members m where m.society_id = new.society_id and m.user_id = new.assignee_id
  ) then
    raise exception 'Card assignee must belong to the same society' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.board_cards_same_society() from public;

create trigger board_cards_same_society before insert or update on public.board_cards
  for each row execute function private.board_cards_same_society();

revoke all on public.board_columns, public.board_cards from anon, authenticated;
grant all on public.board_columns, public.board_cards to service_role;

grant select, delete on public.board_columns to authenticated;
grant insert (society_id, title, position) on public.board_columns to authenticated;
grant update (title, position) on public.board_columns to authenticated;

grant select, delete on public.board_cards to authenticated;
grant insert (society_id, column_id, title, description, position, priority, labels, assignee_id, due_date, event_id, created_by)
  on public.board_cards to authenticated;
grant update (column_id, title, description, position, priority, labels, assignee_id, due_date, event_id)
  on public.board_cards to authenticated;

alter table public.board_columns enable row level security;
alter table public.board_cards enable row level security;

create policy "members read board columns" on public.board_columns for select to authenticated
  using (private.is_member(society_id));
create policy "editors create board columns" on public.board_columns for insert to authenticated
  with check (private.has_role(society_id, '{owner,committee}'));
create policy "editors update board columns" on public.board_columns for update to authenticated
  using (private.has_role(society_id, '{owner,committee}'))
  with check (private.has_role(society_id, '{owner,committee}'));
create policy "editors delete board columns" on public.board_columns for delete to authenticated
  using (private.has_role(society_id, '{owner,committee}'));

create policy "members read board cards" on public.board_cards for select to authenticated
  using (private.is_member(society_id));
create policy "editors create board cards" on public.board_cards for insert to authenticated
  with check (created_by = (select auth.uid()) and private.has_role(society_id, '{owner,committee}'));
create policy "editors update board cards" on public.board_cards for update to authenticated
  using (private.has_role(society_id, '{owner,committee}'))
  with check (private.has_role(society_id, '{owner,committee}'));
create policy "editors delete board cards" on public.board_cards for delete to authenticated
  using (private.has_role(society_id, '{owner,committee}'));
