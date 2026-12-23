-- The hackathon demo tables are no longer read by the app: sandbox plans now live in public.events
-- (is_demo = true). No production data existed in them.
drop table if exists public.event_faqs cascade;
drop table if exists public.budget_items cascade;
drop table if exists public.risk_items cascade;
drop table if exists public.event_plans cascade;
drop table if exists public.processed_webhook_events cascade;
