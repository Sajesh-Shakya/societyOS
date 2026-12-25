-- A free Supabase project is paused after 7 days with no database activity. The keep-alive workflow
-- calls this through the REST API with the publishable key, which runs one real query. It reads no
-- table and returns nothing about the project, so it is safe for anonymous callers.
create function public.keepalive() returns boolean
  language sql stable security invoker set search_path = ''
as $$ select true $$;
revoke all on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated, service_role;
