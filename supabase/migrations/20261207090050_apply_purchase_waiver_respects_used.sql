-- Migration: apply_purchase_waiver respects a session pass's already-used sessions.
-- Before: the session_pass branch waived up to covers_sessions NEW rows on every call, so a
-- re-apply (reapply_waivers_for_person, e.g. from change_purchase_match) gave a used pass
-- extra sessions. Now the limit is covers_sessions minus the rows this purchase already waives.
-- Body copied from 20261014090000_add_covers_until_and_seed_passes.sql (latest definition);
-- only the session_pass limit changes.
create or replace function public.apply_purchase_waiver(target_purchase_id uuid)
returns int
language plpgsql
set search_path = public
as $$
declare
  v_person_id uuid;
  v_club_id uuid;
  v_product_kind text;
  v_covers_sessions int;
  v_covers_until timestamptz;
  v_already_used int;
  v_waived_count int;
begin
  select p.person_id, p.club_id, pr.kind, pr.covers_sessions, pr.covers_until
  into v_person_id, v_club_id, v_product_kind, v_covers_sessions, v_covers_until
  from public.purchase p
  join public.product pr on pr.id = p.product_id
  where p.id = target_purchase_id;

  if v_person_id is null then
    return 0;
  end if;

  if v_product_kind = 'session_pass' and v_covers_sessions is not null then
    select count(*) into v_already_used
    from public.attendance_record ar
    where ar.club_id = v_club_id
      and ar.waived_by_purchase_id = target_purchase_id;

    with to_waive as (
      select oa.id
      from public.outstanding_attendance oa
      where oa.person_id = v_person_id
        and (v_covers_until is null or oa.starts_at < v_covers_until)
      order by oa.starts_at asc
      limit greatest(v_covers_sessions - v_already_used, 0)
    )
    update public.attendance_record
    set waived_by_purchase_id = target_purchase_id
    where id in (select id from to_waive)
      and waived_by_purchase_id is null;
    get diagnostics v_waived_count = row_count;

  elsif v_product_kind in ('term_pass', 'annual_pass') then
    -- The term/annual covers_days/covers_until window is enforced
    -- continuously by outstanding_attendance's own NOT EXISTS clause, not
    -- here -- this just waives whatever currently qualifies.
    with to_waive as (
      select oa.id
      from public.outstanding_attendance oa
      where oa.person_id = v_person_id
    )
    update public.attendance_record
    set waived_by_purchase_id = target_purchase_id
    where id in (select id from to_waive)
      and waived_by_purchase_id is null;
    get diagnostics v_waived_count = row_count;

  else
    v_waived_count := 0;
  end if;

  return v_waived_count;
end;
$$;

revoke execute on function public.apply_purchase_waiver(uuid) from public, anon, authenticated;
grant execute on function public.apply_purchase_waiver(uuid) to service_role;
