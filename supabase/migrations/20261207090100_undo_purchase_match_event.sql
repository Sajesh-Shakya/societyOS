-- Migration: purchase match review -- undo_purchase_match_event.
-- Spec: docs/superpowers/specs/2026-11-26-purchase-match-review-design.md
-- Restores a purchase to an event's from_* state directly (change_purchase_match always writes
-- manual_matched/unmatched, so it cannot bring back cid/email/name_matched), stamps the event as
-- undone and writes no new event. Waivers: release everything this purchase waived, then
-- reapply_waivers_for_person for both people (apply_purchase_waiver is idempotent since 20261207090050).

create or replace function public.undo_purchase_match_event(
  target_club_id uuid,
  p_event_id uuid,
  actor text
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  ev public.purchase_match_event%rowtype;
  cur public.purchase%rowtype;
  v_latest_id uuid;
begin
  select * into ev from public.purchase_match_event
   where id = p_event_id and club_id = target_club_id;
  if not found then
    raise exception 'Nothing to undo';
  end if;

  -- Every writer (change_purchase_match and this function) locks the purchase first, so the
  -- checks below see a stable event trail.
  select * into cur from public.purchase
   where id = ev.purchase_id and club_id = target_club_id
   for update;
  if not found then
    raise exception 'Nothing to undo';
  end if;

  -- Re-read the event under the lock (it may have been undone meanwhile).
  select * into ev from public.purchase_match_event
   where id = p_event_id and club_id = target_club_id;
  if ev.undone_at is not null then
    raise exception 'Nothing to undo';
  end if;

  select id into v_latest_id from public.purchase_match_event
   where club_id = target_club_id
     and purchase_id = ev.purchase_id
     and undone_at is null
   order by at desc, id desc
   limit 1;
  if v_latest_id is distinct from ev.id then
    raise exception 'Nothing to undo';
  end if;

  -- change_purchase_match always clears suggested_person_id, so the event's "to" suggestion is null.
  if cur.person_id is distinct from ev.to_person_id
     or cur.match_status is distinct from ev.to_status
     or cur.suggested_person_id is not null then
    raise exception 'Purchase has changed';
  end if;

  -- The original person was deleted since (FK set null): restoring would leave a matched status with no person.
  if ev.from_person_id is null and ev.from_status <> 'unmatched' then
    raise exception 'Person not found';
  end if;

  update public.attendance_record
     set waived_by_purchase_id = null
   where waived_by_purchase_id = ev.purchase_id
     and club_id = target_club_id;

  update public.purchase
     set person_id = ev.from_person_id,
         match_status = ev.from_status,
         suggested_person_id = ev.from_suggested_person_id,
         manual_matched_by = ev.from_manual_matched_by,
         manual_matched_at = ev.from_manual_matched_at
   where id = ev.purchase_id and club_id = target_club_id;

  update public.purchase_match_event
     set undone_at = now(),
         undone_by = actor
   where id = ev.id and club_id = target_club_id;

  if cur.person_id is not null then
    perform public.reapply_waivers_for_person(cur.person_id);
  end if;
  if ev.from_person_id is not null and ev.from_person_id is distinct from cur.person_id then
    perform public.reapply_waivers_for_person(ev.from_person_id);
  end if;

  return jsonb_build_object('purchase_id', ev.purchase_id, 'from_person_id', cur.person_id, 'to_person_id', ev.from_person_id);
end;
$$;

comment on function public.undo_purchase_match_event(uuid, uuid, text) is
  'Undoes the latest un-undone purchase_match_event of its purchase: restores person_id, match_status, suggested_person_id and manual_matched_by/at from the event''s from_* values, releases the purchase''s waivers and re-applies them for both people, stamps undone_at/undone_by (no new event). Raises Nothing to undo / Purchase has changed / Person not found. Returns {purchase_id, from_person_id, to_person_id} (people before/after the undo).';

revoke execute on function public.undo_purchase_match_event(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.undo_purchase_match_event(uuid, uuid, text) to service_role;
