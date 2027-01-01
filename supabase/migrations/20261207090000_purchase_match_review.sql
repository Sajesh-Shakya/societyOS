-- Migration: purchase match review (suggestions, switch, undo) -- schema + change_purchase_match.
-- Spec: docs/superpowers/specs/2026-11-26-purchase-match-review-design.md
-- Additive only: one new column on purchase, one new table, one new function.

-- 1. Saved name-only suggestion on an unmatched purchase (same-club FK pattern of 20261102090000).
alter table public.purchase add column if not exists suggested_person_id uuid null;

alter table public.purchase
  add constraint purchase_suggested_person_club_fkey
  foreign key (suggested_person_id, club_id) references public.person (id, club_id)
  on delete set null (suggested_person_id);

create index if not exists purchase_suggested_person_idx
  on public.purchase (suggested_person_id) where suggested_person_id is not null;

comment on column public.purchase.suggested_person_id is
  'Name-only match waiting for admin approval. Set only while match_status = ''unmatched''; counts for nothing (no waivers, debt or is_student) until approved.';

-- 2. Append-only log of hand changes to a purchase''s match (only undone_at/undone_by are ever updated).
create table if not exists public.purchase_match_event (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.club (id),
  purchase_id uuid not null,
  action text not null check (action in ('match', 'rematch', 'unmatch')),
  from_person_id uuid null,
  from_status text not null,
  from_suggested_person_id uuid null,
  from_manual_matched_by text null,
  from_manual_matched_at timestamptz null,
  to_person_id uuid null,
  to_status text not null,
  by_email text not null,
  at timestamptz not null default now(),
  undone_at timestamptz null,
  undone_by text null,
  -- The event belongs to its purchase: deleting the purchase (e.g. deleteUpload) removes its history.
  constraint purchase_match_event_purchase_club_fkey
    foreign key (purchase_id, club_id) references public.purchase (id, club_id) on delete cascade,
  constraint purchase_match_event_from_person_club_fkey
    foreign key (from_person_id, club_id) references public.person (id, club_id) on delete set null (from_person_id),
  constraint purchase_match_event_from_suggested_person_club_fkey
    foreign key (from_suggested_person_id, club_id) references public.person (id, club_id) on delete set null (from_suggested_person_id),
  constraint purchase_match_event_to_person_club_fkey
    foreign key (to_person_id, club_id) references public.person (id, club_id) on delete set null (to_person_id)
);

create index if not exists purchase_match_event_club_purchase_idx
  on public.purchase_match_event (club_id, purchase_id, at desc);
-- FK lookups on person delete.
create index if not exists purchase_match_event_from_person_idx
  on public.purchase_match_event (from_person_id) where from_person_id is not null;
create index if not exists purchase_match_event_from_suggested_person_idx
  on public.purchase_match_event (from_suggested_person_id) where from_suggested_person_id is not null;
create index if not exists purchase_match_event_to_person_idx
  on public.purchase_match_event (to_person_id) where to_person_id is not null;

alter table public.purchase_match_event enable row level security; -- deny-all; admin client only

-- 3. change_purchase_match: atomic compare-and-set of a purchase's person, the event row and the
--    waiver release / re-apply for the old and new person. p_to_person_id null means unmatched.
create or replace function public.change_purchase_match(
  target_club_id uuid,
  p_purchase_id uuid,
  p_to_person_id uuid,
  p_expected_person_id uuid,
  p_expected_status text,
  p_action text,
  actor text
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  cur public.purchase%rowtype;
  v_to_status text;
  v_event_id uuid;
begin
  select * into cur from public.purchase
   where id = p_purchase_id and club_id = target_club_id
   for update;
  if not found then
    raise exception 'Purchase not found';
  end if;

  if cur.person_id is distinct from p_expected_person_id
     or cur.match_status is distinct from p_expected_status then
    raise exception 'Purchase has changed';
  end if;

  if p_to_person_id is not null
     and not exists (select 1 from public.person where id = p_to_person_id and club_id = target_club_id) then
    raise exception 'Person not found';
  end if;

  -- Same person (or unmatched -> unmatched): nothing to do, no event.
  if cur.person_id is not distinct from p_to_person_id then
    return jsonb_build_object('event_id', null, 'from_person_id', cur.person_id, 'to_person_id', p_to_person_id);
  end if;

  v_to_status := case when p_to_person_id is null then 'unmatched' else 'manual_matched' end;

  -- apply_purchase_waiver never releases, so free everything this purchase waived (any person).
  update public.attendance_record
     set waived_by_purchase_id = null
   where waived_by_purchase_id = p_purchase_id
     and club_id = target_club_id;

  update public.purchase
     set person_id = p_to_person_id,
         match_status = v_to_status,
         manual_matched_by = case when p_to_person_id is null then null else actor end,
         manual_matched_at = case when p_to_person_id is null then null else now() end,
         suggested_person_id = null
   where id = p_purchase_id and club_id = target_club_id;

  insert into public.purchase_match_event (
    club_id, purchase_id, action,
    from_person_id, from_status, from_suggested_person_id, from_manual_matched_by, from_manual_matched_at,
    to_person_id, to_status, by_email
  ) values (
    target_club_id, p_purchase_id, p_action,
    cur.person_id, cur.match_status, cur.suggested_person_id, cur.manual_matched_by, cur.manual_matched_at,
    p_to_person_id, v_to_status, actor
  )
  returning id into v_event_id;

  if cur.person_id is not null then
    perform public.reapply_waivers_for_person(cur.person_id);
  end if;
  if p_to_person_id is not null then
    perform public.reapply_waivers_for_person(p_to_person_id);
  end if;

  return jsonb_build_object('event_id', v_event_id, 'from_person_id', cur.person_id, 'to_person_id', p_to_person_id);
end;
$$;

comment on function public.change_purchase_match(uuid, uuid, uuid, uuid, text, text, text) is
  'Moves a purchase to another person (or to unmatched when p_to_person_id is null) if it still has the expected person/status: releases its waivers, records a purchase_match_event, then re-applies waivers for the old and new person. Raises Purchase not found / Purchase has changed / Person not found. Same person is a no-op (event_id null). See lib/identity/rematch-purchase.ts.';

revoke execute on function public.change_purchase_match(uuid, uuid, uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.change_purchase_match(uuid, uuid, uuid, uuid, text, text, text) to service_role;
