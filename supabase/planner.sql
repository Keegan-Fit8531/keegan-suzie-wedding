-- Wedding planner: the Planner tab of the host dashboard (host.html → js/planner/).
-- Live: applied to the wedding project as the migration "wedding_planner". To change it, edit this file and the
-- preview's copy of the same rules (tools/preview/backend.mjs), try it in the local preview (tools/README.md), then
-- run the whole file again in the SQL editor. Running it again is safe.
--
-- Like the rest of this project, the tables have row level security on and no policies: nothing reads or
-- writes them directly. Everything goes through the security definer functions below, which check either
-- the host PIN (the dashboard) or the Paydays sync key (the budget app, for the Budget tab).
--
-- Secrets live in private.host_secrets, which is never exposed through the API and is not in this repo:
--   pin_sha256   the host PIN's SHA-256 (hex). Set it once in the SQL editor:
--                  insert into private.host_secrets values ('pin_sha256', encode(sha256(convert_to('<PIN>', 'UTF8')), 'hex'))
--                  on conflict (name) do update set value = excluded.value;
--                The older host_* functions still compare the PIN themselves: change both if the PIN changes.
--   paydays_key  the key Paydays syncs with, made by host_planner_paydays_key().
--
-- Budget sync with Paydays (budget-app, services/wedding/). Paydays owns the money:
--   * planner_costs.data is Paydays' copy of each cost in its wedding goal, written only by
--     paydays_wedding_push().
--   * A change made in the planner is stored as planner_costs.pending ({op: add|edit|delete, fields}), and
--     the planner shows it on top of data. Paydays takes the pending changes (paydays_wedding_pull()),
--     applies them with its own money rules, then pushes its new copy with an "ack" for each change,
--     which clears it. An ack names the pending_at it applied, so a change edited again in the meantime stays.
--   * planner_costs.extra (a note and a link) is the planner's own and never goes to Paydays.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.host_secrets (
  name text primary key,
  value text not null
);
revoke all on private.host_secrets from public, anon, authenticated;

create or replace function private.assert_host_pin(p_pin text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_pin is null or not exists (
    select 1 from private.host_secrets
    where name = 'pin_sha256' and value = encode(sha256(convert_to(p_pin, 'UTF8')), 'hex')
  ) then
    raise exception 'Incorrect PIN';
  end if;
end;
$$;

create or replace function private.assert_paydays_key(p_key text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_key is null or char_length(p_key) < 32 or not exists (
    select 1 from private.host_secrets where name = 'paydays_key' and value = p_key
  ) then
    raise exception 'This wedding planner connection is no longer valid. Connect again from the wedding planner.';
  end if;
end;
$$;

revoke all on function private.assert_host_pin(text) from public, anon, authenticated;
revoke all on function private.assert_paydays_key(text) from public, anon, authenticated;

-- Tasks, suppliers, shopping and decor items, decor zones, seating tables, run sheet events, helper jobs,
-- people, links and notes. What's in data is up to the planner's pages (js/planner/views/, choices in kinds.js).
create table if not exists public.planner_items (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{4,40}$'),
  kind text not null check (kind in ('task', 'supplier', 'item', 'zone', 'table', 'event', 'job', 'person', 'link', 'note')),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 16000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists planner_items_live on public.planner_items (kind) where deleted_at is null;

-- The Budget tab's cost lines, mirrored with the wedding goal in Paydays (see the top of this file).
create table if not exists public.planner_costs (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,40}$'),
  data jsonb check (data is null or (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 8000)),
  pending jsonb check (pending is null or (jsonb_typeof(pending) = 'object' and pending->>'op' in ('add', 'edit', 'delete') and pg_column_size(pending) <= 8000)),
  pending_at timestamptz,
  extra jsonb not null default '{}'::jsonb check (jsonb_typeof(extra) = 'object' and pg_column_size(extra) <= 8000),
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

-- Small settings: 'paydays' (written only by the sync: the goal's summary, its people and categories, when
-- it last synced) and the planner's own display choices (written by host_planner_setting_save).
create table if not exists public.planner_settings (
  key text primary key check (key ~ '^[a-z_]{1,40}$'),
  value jsonb not null check (pg_column_size(value) <= 32000),
  updated_at timestamptz not null default now()
);

alter table public.planner_items enable row level security;
alter table public.planner_costs enable row level security;
alter table public.planner_settings enable row level security;
revoke all on public.planner_items, public.planner_costs, public.planner_settings from anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- Host dashboard
-- ---------------------------------------------------------------------------------------------------------

create or replace function private.planner_cost_json(c public.planner_costs)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id, 'data', c.data, 'pending', c.pending, 'pending_at', c.pending_at,
    'extra', c.extra, 'sort_order', c.sort_order, 'updated_at', c.updated_at
  );
$$;
revoke all on function private.planner_cost_json(public.planner_costs) from public, anon, authenticated;

create or replace function private.planner_item_json(i public.planner_items)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', i.id, 'kind', i.kind, 'data', i.data,
    'created_at', i.created_at, 'updated_at', i.updated_at, 'deleted_at', i.deleted_at
  );
$$;
revoke all on function private.planner_item_json(public.planner_items) from public, anon, authenticated;

-- Everything the Planner tab shows. Items deleted more than 60 days ago are cleared out first.
create or replace function public.host_planner(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sync jsonb;
  v_key_at timestamptz;
begin
  perform private.assert_host_pin(p_pin);
  delete from public.planner_items where deleted_at < now() - interval '60 days';
  select value into v_sync from public.planner_settings where key = 'paydays';
  select (value::jsonb ->> 'created_at')::timestamptz into v_key_at
  from private.host_secrets where name = 'paydays_key_meta';
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(private.planner_item_json(i) order by i.created_at, i.id)
      from public.planner_items i where i.deleted_at is null
    ), '[]'::jsonb),
    'costs', coalesce((
      select jsonb_agg(private.planner_cost_json(c) order by c.sort_order, c.id)
      from public.planner_costs c
    ), '[]'::jsonb),
    'settings', coalesce((
      select jsonb_object_agg(s.key, s.value) from public.planner_settings s where s.key <> 'paydays'
    ), '{}'::jsonb),
    'paydays', coalesce(v_sync, '{}'::jsonb) || jsonb_build_object(
      'has_key', exists (select 1 from private.host_secrets where name = 'paydays_key'),
      'key_created_at', v_key_at
    ),
    'server_time', now()
  );
end;
$$;

-- Add or change one item. data is merged into what's saved (a key set to null is removed) unless replace is
-- true. base is the updated_at the dashboard last saw: if the item has changed since, nothing is saved and the
-- error's hint is 'conflict'. Leave base out to save regardless (quick ticks, which only change one field).
create or replace function public.host_planner_save(p_pin text, p_item jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text := p_item->>'id';
  v_kind text := p_item->>'kind';
  v_data jsonb := coalesce(p_item->'data', '{}'::jsonb);
  v_base timestamptz := nullif(p_item->>'base', '')::timestamptz;
  v_replace boolean := coalesce((p_item->>'replace')::boolean, false);
  v_row public.planner_items;
begin
  perform private.assert_host_pin(p_pin);
  if v_id is null or v_kind is null then raise exception 'Missing the item''s id or kind.'; end if;
  if jsonb_typeof(v_data) <> 'object' then raise exception 'The item''s details must be an object.'; end if;
  select * into v_row from public.planner_items where id = v_id for update;
  if found then
    if v_row.kind <> v_kind then raise exception 'That item is a different kind.'; end if;
    if v_base is not null and v_row.updated_at <> v_base then
      raise exception 'This was changed on another device while you were editing it.' using hint = 'conflict';
    end if;
    update public.planner_items
    set data = jsonb_strip_nulls(case when v_replace then v_data else data || v_data end),
        updated_at = clock_timestamp(),
        deleted_at = null
    where id = v_id
    returning * into v_row;
  else
    if (select count(*) from public.planner_items) >= 5000 then
      raise exception 'The planner is full (5,000 items). Delete some old ones first.';
    end if;
    insert into public.planner_items (id, kind, data, updated_at)
    values (v_id, v_kind, jsonb_strip_nulls(v_data), clock_timestamp())
    returning * into v_row;
  end if;
  return private.planner_item_json(v_row);
end;
$$;

-- Add many new items at once (the starter lists). Items whose id is already used are skipped.
create or replace function public.host_planner_add_many(p_pin text, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_out jsonb := '[]'::jsonb;
  v_row public.planner_items;
begin
  perform private.assert_host_pin(p_pin);
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 200 then
    raise exception 'Send up to 200 items at a time.';
  end if;
  if (select count(*) from public.planner_items) + jsonb_array_length(p_items) > 5000 then
    raise exception 'The planner is full (5,000 items). Delete some old ones first.';
  end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    insert into public.planner_items (id, kind, data, updated_at)
    values (v_item->>'id', v_item->>'kind', jsonb_strip_nulls(coalesce(v_item->'data', '{}'::jsonb)), clock_timestamp())
    on conflict (id) do nothing
    returning * into v_row;
    if found then v_out := v_out || jsonb_build_array(private.planner_item_json(v_row)); end if;
  end loop;
  return v_out;
end;
$$;

-- Delete an item (kept 60 days, so it can be put back), or put a deleted one back.
create or replace function public.host_planner_delete(p_pin text, p_id text, p_restore boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.planner_items;
begin
  perform private.assert_host_pin(p_pin);
  update public.planner_items
  set deleted_at = case when p_restore then null else clock_timestamp() end,
      updated_at = clock_timestamp()
  where id = p_id
  returning * into v_row;
  if not found then raise exception 'That item no longer exists.'; end if;
  return private.planner_item_json(v_row);
end;
$$;

-- Seat guests at a table (p_table_id), or take them off every table (p_table_id null). A guest is only ever
-- at one table: they're taken off any other first. Returns every table that changed.
create or replace function public.host_planner_seat(p_pin text, p_guest_ids jsonb, p_table_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids jsonb;
  v_changed text[] := '{}';
  v_table public.planner_items;
begin
  perform private.assert_host_pin(p_pin);
  if jsonb_typeof(p_guest_ids) <> 'array' or jsonb_array_length(p_guest_ids) > 100 then
    raise exception 'Choose up to 100 guests at a time.';
  end if;
  -- Each guest once, in the order given.
  select coalesce(jsonb_agg(value order by n), '[]'::jsonb) into v_ids
  from (
    select value, min(n) as n
    from jsonb_array_elements_text(p_guest_ids) with ordinality as x(value, n)
    group by value
  ) d;
  if p_table_id is not null and not exists (
    select 1 from public.planner_items where id = p_table_id and kind = 'table' and deleted_at is null
  ) then
    raise exception 'That table no longer exists.';
  end if;
  -- Off every other table.
  for v_table in
    select * from public.planner_items
    where kind = 'table' and id is distinct from p_table_id
      and coalesce(data->'guests', '[]'::jsonb) ?| array(select jsonb_array_elements_text(v_ids))
    for update
  loop
    update public.planner_items
    set data = jsonb_set(data, '{guests}', coalesce((
          select jsonb_agg(g order by n) from jsonb_array_elements(data->'guests') with ordinality as x(g, n)
          where not (v_ids @> jsonb_build_array(g))
        ), '[]'::jsonb)),
        updated_at = clock_timestamp()
    where id = v_table.id;
    v_changed := v_changed || v_table.id;
  end loop;
  -- Onto this one, after whoever's already there.
  if p_table_id is not null then
    update public.planner_items
    set data = jsonb_set(data, '{guests}', coalesce(data->'guests', '[]'::jsonb) || coalesce((
          select jsonb_agg(g order by n) from jsonb_array_elements(v_ids) with ordinality as x(g, n)
          where not (coalesce(data->'guests', '[]'::jsonb) @> jsonb_build_array(g))
        ), '[]'::jsonb)),
        updated_at = clock_timestamp()
    where id = p_table_id;
    v_changed := v_changed || p_table_id;
  end if;
  return coalesce((
    select jsonb_agg(private.planner_item_json(i)) from public.planner_items i where i.id = any(v_changed)
  ), '[]'::jsonb);
end;
$$;

-- A display choice for the planner (e.g. the decor map's background). 'paydays' belongs to the sync.
create or replace function public.host_planner_setting_save(p_pin text, p_key text, p_value jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_host_pin(p_pin);
  if p_key is null or p_key = 'paydays' or p_key !~ '^[a-z_]{1,40}$' then raise exception 'That setting can''t be changed here.'; end if;
  if p_value is null then
    delete from public.planner_settings where key = p_key;
  else
    insert into public.planner_settings (key, value) values (p_key, p_value)
    on conflict (key) do update set value = excluded.value, updated_at = now();
  end if;
  return coalesce((select jsonb_object_agg(s.key, s.value) from public.planner_settings s where s.key <> 'paydays'), '{}'::jsonb);
end;
$$;

-- Add or change a budget line. p_fields: only the Paydays fields that changed (name, amount in cents, category,
-- due, pay: no|fund|outside, paidBy, paidOn); they wait in pending until Paydays takes them. p_extra (note,
-- link) is the planner's own and replaces what was there; null leaves it.
create or replace function public.host_planner_cost_save(p_pin text, p_id text, p_fields jsonb, p_extra jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.planner_costs;
  v_fields jsonb := coalesce(p_fields, '{}'::jsonb);
begin
  perform private.assert_host_pin(p_pin);
  if jsonb_typeof(v_fields) <> 'object' then raise exception 'The cost''s details must be an object.'; end if;
  select * into v_row from public.planner_costs where id = p_id for update;
  if not found then
    if not (v_fields ? 'name' and v_fields ? 'amount') then raise exception 'A new cost needs a name and an amount.'; end if;
    if (select count(*) from public.planner_costs) >= 500 then raise exception 'That''s 500 costs: delete some first.'; end if;
    insert into public.planner_costs (id, data, pending, pending_at, extra, sort_order, updated_at)
    values (p_id, null, jsonb_build_object('op', 'add', 'fields', v_fields), clock_timestamp(),
      jsonb_strip_nulls(coalesce(p_extra, '{}'::jsonb)),
      coalesce((select max(sort_order) + 1 from public.planner_costs), 0), clock_timestamp())
    returning * into v_row;
    return private.planner_cost_json(v_row);
  end if;
  if v_fields <> '{}'::jsonb then
    update public.planner_costs
    set pending = jsonb_build_object(
          'op', case when data is null then 'add' else 'edit' end,
          'fields', case when pending is null or pending->>'op' = 'delete' then v_fields
                         else coalesce(pending->'fields', '{}'::jsonb) || v_fields end),
        pending_at = clock_timestamp(),
        updated_at = clock_timestamp()
    where id = p_id
    returning * into v_row;
  end if;
  if p_extra is not null then
    update public.planner_costs set extra = jsonb_strip_nulls(p_extra), updated_at = clock_timestamp()
    where id = p_id
    returning * into v_row;
  end if;
  return private.planner_cost_json(v_row);
end;
$$;

-- Delete a budget line: one Paydays hasn't had yet goes straight away; otherwise Paydays deletes it when it syncs.
-- p_undo instead cancels the change waiting for Paydays (a new line not sent yet is removed).
create or replace function public.host_planner_cost_delete(p_pin text, p_id text, p_undo boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.planner_costs;
begin
  perform private.assert_host_pin(p_pin);
  select * into v_row from public.planner_costs where id = p_id for update;
  if not found then raise exception 'That cost no longer exists.'; end if;
  if v_row.data is null then
    delete from public.planner_costs where id = p_id;
    return jsonb_build_object('id', p_id, 'removed', true);
  end if;
  update public.planner_costs
  set pending = case when p_undo then null else jsonb_build_object('op', 'delete', 'fields', '{}'::jsonb) end,
      pending_at = case when p_undo then null else clock_timestamp() end,
      updated_at = clock_timestamp()
  where id = p_id
  returning * into v_row;
  return private.planner_cost_json(v_row);
end;
$$;

-- The key Paydays connects with (made the first time; p_new makes a new one, which disconnects Paydays until
-- it's connected again with the new link).
create or replace function public.host_planner_paydays_key(p_pin text, p_new boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text;
begin
  perform private.assert_host_pin(p_pin);
  select value into v_key from private.host_secrets where name = 'paydays_key';
  if v_key is null or p_new then
    v_key := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    insert into private.host_secrets (name, value) values ('paydays_key', v_key)
    on conflict (name) do update set value = excluded.value;
    insert into private.host_secrets (name, value) values ('paydays_key_meta', jsonb_build_object('created_at', now())::text)
    on conflict (name) do update set value = excluded.value;
  end if;
  return jsonb_build_object('key', v_key);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Paydays (budget-app, services/wedding/)
-- ---------------------------------------------------------------------------------------------------------

-- Changes made in the planner that Paydays hasn't applied yet, oldest first.
create or replace function public.paydays_wedding_pull(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_paydays_key(p_key);
  return jsonb_build_object(
    'ops', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'op', c.pending->>'op', 'fields', coalesce(c.pending->'fields', '{}'::jsonb), 'at', c.pending_at
      ) order by c.pending_at, c.id)
      from public.planner_costs c where c.pending is not null
    ), '[]'::jsonb),
    'server_time', now()
  );
end;
$$;

-- Paydays' copy of the wedding goal after it has applied the planner's changes:
--   costs: every cost, in Paydays' order ({id, name, amount, category, due, paid, paidOutside, paidBy,
--          paidSplit, paidOn, spent}, amounts in cents);
--   acks: [{id, at}] the changes it applied (at = the pending_at it pulled);
--   goal: the fund's summary; people: who puts money in; categories: its cost categories.
-- A cost Paydays no longer has, with no change waiting in the planner, is removed here too.
create or replace function public.paydays_wedding_push(p_key text, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_costs jsonb := coalesce(p_payload->'costs', '[]'::jsonb);
  v_acks jsonb := coalesce(p_payload->'acks', '[]'::jsonb);
  v_ids text[];
begin
  perform private.assert_paydays_key(p_key);
  if jsonb_typeof(v_costs) <> 'array' or jsonb_array_length(v_costs) > 500 then raise exception 'Send up to 500 costs.'; end if;
  if jsonb_typeof(v_acks) <> 'array' then raise exception 'acks must be a list.'; end if;
  if exists (
    select 1 from jsonb_array_elements(v_costs) c
    where jsonb_typeof(c) <> 'object' or coalesce(c->>'id', '') !~ '^[A-Za-z0-9_-]{1,40}$'
  ) then
    raise exception 'Every cost needs an id.';
  end if;

  -- 1. The changes Paydays applied are done (unless they were changed again since it pulled them).
  update public.planner_costs c
  set pending = null, pending_at = null, updated_at = clock_timestamp()
  from jsonb_array_elements(v_acks) a
  where c.id = a->>'id' and c.pending_at = (a->>'at')::timestamptz;

  -- 2. Paydays' copy of each cost, in its order.
  insert into public.planner_costs (id, data, sort_order, updated_at)
  select c->>'id', c - 'id', (n - 1)::integer, clock_timestamp()
  from jsonb_array_elements(v_costs) with ordinality as x(c, n)
  on conflict (id) do update
  set data = excluded.data, sort_order = excluded.sort_order, updated_at = clock_timestamp()
  where public.planner_costs.data is distinct from excluded.data
     or public.planner_costs.sort_order <> excluded.sort_order;

  -- 3. Gone from Paydays: deleted there (or by a delete it just applied).
  select coalesce(array_agg(c->>'id'), '{}') into v_ids from jsonb_array_elements(v_costs) c;
  delete from public.planner_costs
  where data is not null and pending is null and not (id = any(v_ids));

  insert into public.planner_settings (key, value)
  values ('paydays', jsonb_build_object(
    'goal', coalesce(p_payload->'goal', '{}'::jsonb),
    'people', coalesce(p_payload->'people', '[]'::jsonb),
    'categories', coalesce(p_payload->'categories', '[]'::jsonb),
    'synced_at', now()
  ))
  on conflict (key) do update set value = excluded.value, updated_at = now();

  return jsonb_build_object(
    'synced_at', now(),
    'waiting', (select count(*) from public.planner_costs where pending is not null)
  );
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.host_planner(text)',
    'public.host_planner_save(text, jsonb)',
    'public.host_planner_add_many(text, jsonb)',
    'public.host_planner_delete(text, text, boolean)',
    'public.host_planner_seat(text, jsonb, text)',
    'public.host_planner_setting_save(text, text, jsonb)',
    'public.host_planner_cost_save(text, text, jsonb, jsonb)',
    'public.host_planner_cost_delete(text, text, boolean)',
    'public.host_planner_paydays_key(text, boolean)',
    'public.paydays_wedding_pull(text)',
    'public.paydays_wedding_push(text, jsonb)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end;
$$;
