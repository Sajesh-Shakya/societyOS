-- Migration: edit-name / archive audit log, and hide archived people from name search.
-- Additive: one new table; search_person_by_name gains "and archived_at is null".

create table if not exists public.person_edit_log (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.club(id),
  person_id uuid not null,            -- no FK: the person may later be merged away
  action text not null check (action in ('rename', 'archive', 'unarchive')),
  old_value text,
  new_value text,
  edited_by text not null,
  edited_at timestamptz not null default now()
);
create index if not exists person_edit_log_person_idx on public.person_edit_log (club_id, person_id, edited_at desc);
alter table public.person_edit_log enable row level security; -- deny-all; admin client only

create or replace function public.search_person_by_name(
  target_club_id uuid,
  search_query text,
  match_limit integer default 8
)
returns table(id uuid, full_name text, email text, cid text, similarity real)
language sql
stable
set search_path to 'public'
as $$
  select
    id,
    full_name,
    email,
    cid,
    greatest(
      similarity(full_name, search_query),
      (case when email ilike '%' || search_query || '%' then 1 else 0 end)::real
    ) as similarity
  from public.person
  where club_id = target_club_id
    and archived_at is null
    and (full_name % search_query or email ilike '%' || search_query || '%')
  order by similarity desc
  limit match_limit;
$$;
