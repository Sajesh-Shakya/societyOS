-- Webhook event dedupe: Linq redelivers on any non-2xx or timeout, so the handler claims each event id
-- before doing work (insert; a unique violation means "already handled"). RLS is on with NO policies:
-- only the server's secret key (which bypasses RLS) can read or write; the public publishable key sees nothing.
-- Rows hold only an opaque event id and channel, no message content and no phone numbers.
create table if not exists public.processed_webhook_events (
  event_id text primary key,
  channel text not null check (channel in ('whatsapp', 'imessage')),
  created_at timestamptz not null default now()
);
alter table public.processed_webhook_events enable row level security;
