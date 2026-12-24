-- Prepared answers for the union form a request goes through. The form's questions live in
-- src/domain/forms; the app strips files and personal-data fields before anything is stored here.
alter table public.requests
  add column form_id text check (form_id is null or form_id ~ '^[a-z]+\.[a-z]+\.[a-z0-9-]{2,40}$'),
  add column answers jsonb not null default '{}'::jsonb
    check (jsonb_typeof(answers) = 'object' and pg_column_size(answers) <= 65536);

-- Answers belong to one form: without a form there are none.
alter table public.requests
  add constraint requests_answers_need_form check (form_id is not null or answers = '{}'::jsonb);

grant insert (form_id, answers) on public.requests to authenticated;
grant update (form_id, answers) on public.requests to authenticated;
