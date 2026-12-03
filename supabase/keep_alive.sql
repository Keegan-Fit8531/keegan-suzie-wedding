-- Heartbeat used by .github/workflows/supabase-keepalive.yml to keep the Free-tier project awake.
-- Applied to the live project on 2026-12-03 as migration "keep_alive_heartbeat_table".
-- Anyone with the publishable key can read the table (it only holds timestamps) and call
-- keep_alive(), but cannot insert, update, or delete rows directly.

create table if not exists public.keep_alive_pings (
  id bigint generated always as identity primary key,
  pinged_at timestamptz not null default now()
);
alter table public.keep_alive_pings enable row level security;
drop policy if exists "keep_alive_pings readable" on public.keep_alive_pings;
create policy "keep_alive_pings readable" on public.keep_alive_pings
  for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.keep_alive_pings from anon, authenticated;
grant select on public.keep_alive_pings to anon, authenticated;

drop function if exists public.keep_alive();
create function public.keep_alive()
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  total bigint;
begin
  insert into public.keep_alive_pings default values;
  delete from public.keep_alive_pings where pinged_at < now() - interval '30 days';
  select count(*) into total from public.keep_alive_pings;
  return json_build_object('ok', true, 'pinged_at', now(), 'pings_last_30_days', total);
end;
$$;
revoke all on function public.keep_alive() from public;
grant execute on function public.keep_alive() to anon, authenticated;
