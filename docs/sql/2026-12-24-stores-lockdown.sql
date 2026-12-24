-- The stores table is closed (user 2026-12-24: "or hn ye bnad krdo"). Replaces stage1f-stores.sql + stage2-stores-secret-columns.sql, which were
-- written on 2026-12-02 and never run. Before: one policy for everyone (using true, check true) and anon + authenticated had every right on
-- every column, API tokens included.
-- After: anon has nothing; a login sees its own stores (creator: all), never the token columns, and may write only the listed columns.
-- The worker uses the service role and is not affected.
-- A NEW COLUMN on stores is not readable in the browser until: grant select (new_column) on public.stores to authenticated;
-- One DO block = all or nothing.
do $lock$
declare r record; cols text;
begin
  set local lock_timeout = '4s';
  -- 1. rules: who may touch which row
  drop policy if exists ne_stores_service on public.stores;
  drop policy if exists ne_stores_select on public.stores;
  drop policy if exists ne_stores_insert on public.stores;
  drop policy if exists ne_stores_update on public.stores;
  drop policy if exists ne_stores_delete on public.stores;
  create policy ne_stores_service on public.stores for all to service_role using (true) with check (true);
  -- "user_id = auth.uid()" stands on its own: insert ... returning asks this rule for a row has_store_access() cannot see yet
  create policy ne_stores_select on public.stores for select to authenticated using (user_id = auth.uid() or public.has_store_access(id));
  create policy ne_stores_insert on public.stores for insert to authenticated with check (user_id = auth.uid());
  create policy ne_stores_update on public.stores for update to authenticated using (public.has_store_access(id)) with check (public.has_store_access(id));
  create policy ne_stores_delete on public.stores for delete to authenticated using (public.is_store_admin(id));
  for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'stores' and policyname not like 'ne\_%' escape '\' loop
    execute format('drop policy %I on public.stores', r.policyname);
  end loop;
  alter table public.stores enable row level security;

  -- 2. rights: anon nothing; a login reads every column but the tokens and writes only what the ERP's pages write from the browser
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols from information_schema.columns
  where table_schema = 'public' and table_name = 'stores' and column_name not in ('meta_access_token','dex_access_token','dex_refresh_token','shopify_client_secret','api_token');
  revoke all on public.stores from public, anon, authenticated;
  execute format('grant select (%s) on public.stores to authenticated', cols);
  grant insert (store_name, user_id) on public.stores to authenticated;
  grant update (store_name, default_weight_kg, default_length_cm, default_width_cm, default_height_cm, label_display_mode) on public.stores to authenticated;
  grant delete on public.stores to authenticated;
  grant all on public.stores to service_role;
end $lock$;

-- ROLLBACK (opens the table again, only if the ERP stops working):
-- create policy rollback_stores_public_all on public.stores for all to public using (true) with check (true);
-- grant select, insert, update, delete on public.stores to authenticated;

-- CHECK (read-only)
select concat_ws(' | ', 'rls', (select relrowsecurity from pg_class where oid = 'public.stores'::regclass),
  'policies', (select string_agg(policyname || ':' || roles::text, ', ' order by policyname) from pg_policies where tablename = 'stores'),
  'anon any', has_any_column_privilege('anon', 'public.stores', 'select,insert,update'), 'login reads name', has_column_privilege('authenticated', 'public.stores', 'store_name', 'select'),
  'login reads tokens', (select bool_or(has_column_privilege('authenticated', 'public.stores', c, 'select')) from unnest(array['meta_access_token','dex_access_token','dex_refresh_token','shopify_client_secret','api_token']) c)) r;
