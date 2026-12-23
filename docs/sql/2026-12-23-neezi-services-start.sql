-- Neezi Ads / CS Support: charge from an earlier day or order (user 2026-12-23: some brands took the service midway).
-- Needs 2026-12-23-neezi-services.sql. Functions and one view, no table change; safe to run twice. Service role only.
begin;
-- every order a service can be charged for (ads: delivered, cs: booked). The one place that says so.
create or replace view public.svc_orders with (security_invoker = true) as
  select d.service, o.store_id, o.order_id::text as order_id,
    coalesce(nullif(o.manual_order_number, ''), k.order_number::text, k.raw_data->>'name') as order_no,
    case d.service when 'ads' then o.delivered_at else o.package_created_at end as event_at, k.created_at::timestamptz as received_at, v.cart
  from svc_settings d
  join order_statuses o on o.order_id is not null
    and case d.service when 'ads' then o.courier_order_status = 'Delivered' and o.delivered_at is not null
        else o.dex_tracking_number is not null and o.package_created_at is not null end
  join shopify_orders_cache k on k.id = o.order_id and k.store_id = o.store_id
  cross join lateral (select case when jsonb_typeof(o.line_items_override) = 'array' and jsonb_array_length(o.line_items_override) > 0
    then (select coalesce(sum((coalesce(nullif(li->>'price', ''), '0')::numeric - coalesce(nullif(li->>'discount', ''), '0')::numeric) * coalesce(nullif(li->>'quantity', ''), '1')::numeric), 0) from jsonb_array_elements(o.line_items_override) li)
    else coalesce(nullif(k.raw_data->>'total_price', ''), '0')::numeric end as cart) v;
revoke all on public.svc_orders from anon, authenticated;
grant select on public.svc_orders to service_role;

create or replace function public.svc_in_periods(p_at timestamptz, p_periods jsonb) returns boolean language sql stable as $fn$
  select exists (select 1 from jsonb_array_elements(p_periods) p where p_at >= (p->>'from')::timestamptz and (p->>'to' is null or p_at < (p->>'to')::timestamptz))
$fn$;

-- the day an order number was received (typed with or without #)
create or replace function public.svc_order_at(p_store uuid, p_no text) returns table (order_no text, received_at timestamptz)
language sql stable security definer set search_path = public as $fn$
  select coalesce(nullif(o.manual_order_number, ''), k.order_number::text, k.raw_data->>'name'), k.created_at::timestamptz
  from shopify_orders_cache k left join order_statuses o on o.order_id = k.id and o.store_id = k.store_id
  where k.store_id = p_store and p_no in (ltrim(k.order_number::text, '#'), ltrim(o.manual_order_number, '#'), ltrim(k.raw_data->>'name', '#'))
  order by k.created_at desc limit 1
$fn$;

-- what the account would be with these periods and rates; saved fees stay unless p_recount
create or replace function public.svc_preview(p_store uuid, p_service text, p_periods jsonb, p_slabs jsonb, p_recount boolean)
returns table (orders bigint, charged numeric) language sql stable security definer set search_path = public as $fn$
  select count(*), coalesce(sum(case when p_recount then svc_fee(p_slabs, v.cart) else coalesce(c.fee, svc_fee(p_slabs, v.cart)) end), 0)
  from svc_orders v left join svc_charges c on c.store_id = v.store_id and c.service = v.service and c.order_id = v.order_id
  where v.store_id = p_store and v.service = p_service and svc_in_periods(v.received_at, p_periods)
$fn$;

-- moves the charged periods: orders outside them are no longer charged, new ones are added; p_recount = every fee at today's rate
create or replace function public.svc_restart(p_store uuid, p_service text, p_periods jsonb, p_recount boolean) returns void
language plpgsql security definer set search_path = public as $fn$
begin
  update svc_stores set periods = p_periods, updated_at = now() where store_id = p_store and service = p_service;
  if not found then raise exception 'service not found'; end if;
  delete from svc_charges c where c.store_id = p_store and c.service = p_service and (p_recount
    or not exists (select 1 from svc_orders v where v.store_id = c.store_id and v.service = c.service and v.order_id = c.order_id and svc_in_periods(v.received_at, p_periods)));
  perform svc_sync(p_store);
end $fn$;

-- as before, now reading svc_orders
create or replace function public.svc_sync(p_store uuid default null) returns void language plpgsql security definer set search_path = public as $fn$
begin
  delete from svc_charges c using order_statuses o
  where (p_store is null or c.store_id = p_store) and o.store_id = c.store_id and o.order_id::text = c.order_id
    and case c.service when 'ads' then o.courier_order_status is distinct from 'Delivered' else o.dex_tracking_number is null end;

  insert into svc_charges (store_id, service, order_id, order_no, event_at, cart, fee)
  select v.store_id, v.service, v.order_id, v.order_no, v.event_at, v.cart, svc_fee(coalesce(s.slabs, d.slabs), v.cart)
  from svc_stores s
  join svc_settings d on d.service = s.service
  join svc_orders v on v.store_id = s.store_id and v.service = s.service
  where (p_store is null or s.store_id = p_store) and jsonb_array_length(s.periods) > 0
    and v.received_at >= (select min((p->>'from')::timestamptz) from jsonb_array_elements(s.periods) p)
    and svc_in_periods(v.received_at, s.periods)
  on conflict do nothing;
end $fn$;

revoke all on function public.svc_in_periods(timestamptz, jsonb), public.svc_order_at(uuid, text), public.svc_preview(uuid, text, jsonb, jsonb, boolean), public.svc_restart(uuid, text, jsonb, boolean), public.svc_sync(uuid) from public, anon, authenticated;
grant execute on function public.svc_in_periods(timestamptz, jsonb), public.svc_order_at(uuid, text), public.svc_preview(uuid, text, jsonb, jsonb, boolean), public.svc_restart(uuid, text, jsonb, boolean), public.svc_sync(uuid) to service_role;
commit;
notify pgrst, 'reload schema';
-- ROLLBACK: run the svc_sync part of 2026-12-23-neezi-services.sql again, then
--   drop function public.svc_restart(uuid, text, jsonb, boolean), public.svc_preview(uuid, text, jsonb, jsonb, boolean), public.svc_order_at(uuid, text);
--   drop view public.svc_orders; drop function public.svc_in_periods(timestamptz, jsonb);
