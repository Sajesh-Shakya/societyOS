-- A reminder is for one deadline. When an event is rescheduled its deadlines move, and the new
-- dates must be announced even if the same stage was already sent for the old ones.
alter table public.reminder_log add column due_date date not null default current_date;
alter table public.reminder_log alter column due_date drop default;
alter table public.reminder_log drop constraint reminder_log_pkey;
alter table public.reminder_log add primary key (event_id, requirement_id, stage, due_date);
