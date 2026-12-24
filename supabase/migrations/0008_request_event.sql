-- A request can belong to one of its society's events (the room for the spring grading).
-- Deleting the event keeps the request: the union may still be processing it.
alter table public.requests
  add column event_id uuid references public.events (id) on delete set null;
create index requests_event_id_idx on public.requests (event_id) where event_id is not null;

-- One request per process for an event, so tracking twice cannot make a copy.
create unique index requests_event_process_key on public.requests (event_id, process_id) where event_id is not null;

-- The event must be one of the same society's saved events, never a demo plan or another society's.
-- Runs as the caller, so RLS on events applies: an event the caller cannot read looks the same as one
-- that does not exist, and the error says nothing about other societies.
create function private.requests_event_in_society() returns trigger
  language plpgsql security invoker set search_path = ''
as $$
begin
  if new.event_id is not null and not exists (
    select 1 from public.events e where e.id = new.event_id and e.society_id = new.society_id
  ) then
    raise exception 'Request event must belong to the same society' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function private.requests_event_in_society() from public;
create trigger requests_event_in_society before insert or update of event_id on public.requests
  for each row execute function private.requests_event_in_society();

grant insert (event_id) on public.requests to authenticated;
grant update (event_id) on public.requests to authenticated;
