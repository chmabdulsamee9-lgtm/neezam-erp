-- 2026-12-25: the brand cards (Master Dashboard, an admin's brands) asked get_store_stats once per brand (16 requests).
-- get_stores_stats answers for all of them at once, with the same rules. get_store_stats stays: it is the portal's backup.
--
-- SECURITY DEFINER on purpose: with row level security the access check ran once per ORDER (0.5 to 0.7 s for a creator).
-- Here the very same check, has_store_access(store), runs once per STORE, before anything is counted. A store the user may
-- not open answers 0, like before. Both tables' select policies are exactly has_store_access(store_id): change them together.
create or replace function public.get_stores_stats(p_store_ids uuid[])
returns table(store_id uuid, lifetime_count bigint, today_count bigint, yesterday_count bigint, approved_count bigint)
language sql stable security definer set search_path = public, pg_temp
as $function$
  with asked as materialized (
    select i.id, public.has_store_access(i.id) as ok from (select distinct unnest(p_store_ids) as id) i where i.id is not null
  ),
  d as materialized (select ((timezone('Asia/Karachi', now()))::date::timestamp at time zone 'Asia/Karachi') as t),
  n as (
    select c.store_id,
      count(*) as lifetime_count,
      count(*) filter (where c.created_at >= (select t from d)) as today_count,
      count(*) filter (where c.created_at >= (select t from d) - interval '1 day' and c.created_at < (select t from d)) as yesterday_count,
      count(*) filter (where os.status = 'Approved') as approved_count
    from public.shopify_orders_cache c
    left join public.order_statuses os on os.order_id = c.id and os.store_id::text = c.store_id::text
    where c.store_id in (select id from asked where ok)
    group by c.store_id
  )
  select a.id, coalesce(n.lifetime_count, 0), coalesce(n.today_count, 0), coalesce(n.yesterday_count, 0), coalesce(n.approved_count, 0)
  from asked a left join n on n.store_id = a.id;
$function$;
revoke execute on function public.get_stores_stats(uuid[]) from public, anon;
grant execute on function public.get_stores_stats(uuid[]) to authenticated, service_role;
