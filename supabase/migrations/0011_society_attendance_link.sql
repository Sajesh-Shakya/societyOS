-- Connects a society profile to an attendance club in the shared Supabase project,
-- and lets society admins directly associate existing accounts by email as admins/members.

alter table public.societies
  add column if not exists attendance_club_id uuid;

create unique index if not exists societies_attendance_club_id_idx
  on public.societies (attendance_club_id)
  where attendance_club_id is not null;

-- Authenticated users cannot update attendance_club_id directly; linking goes through
-- verified server actions that confirm both society ownership and attendance club admin authority.
revoke update (attendance_club_id) on public.societies from authenticated;

-- Adds an existing user (matching email in public.profiles) directly to a society.
-- Returns the added user_id, or null if no account with that email exists yet.
create or replace function public.add_society_member_by_email(
  p_society_id uuid,
  p_email text,
  p_role public.member_role
) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_target uuid;
  v_norm text := lower(btrim(p_email));
begin
  if v_actor is null or not private.has_role(p_society_id, '{owner}') then
    raise exception 'Only society admins can add members' using errcode = '42501';
  end if;
  select p.id into v_target from public.profiles p where lower(p.email) = v_norm limit 1;
  if v_target is null then
    return null;
  end if;
  insert into public.society_members (society_id, user_id, role)
    values (p_society_id, v_target, p_role)
    on conflict (society_id, user_id) do update set role = excluded.role;
  return v_target;
end $$;

revoke all on function public.add_society_member_by_email(uuid, text, public.member_role) from public, anon;
grant execute on function public.add_society_member_by_email(uuid, text, public.member_role) to authenticated;
