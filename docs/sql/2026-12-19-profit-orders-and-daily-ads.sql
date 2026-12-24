-- Profit/Loss v2 (2026-12-19): every ORDER of a store (not only the booked parcels), so confirmation, dispatch and delivery can be
-- shown, and Meta's spend per ad per DAY, so a week or a courier statement period can be worked out.
CREATE OR REPLACE FUNCTION public.profit_orders(p_store uuid, p_from timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $fn$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', c.id, 'no', coalesce(nullif(o.manual_order_number, ''), c.order_number, c.raw_data->>'name'), 'created', coalesce(c.created_at, o.package_created_at),
      'status', o.status, 'reason', nullif(o.cancellation_reason, ''), 'shop_cancelled', coalesce(c.raw_data->>'cancelled_at', '') <> '',
      'booked', o.dex_tracking_number is not null, 'package_created_at', o.package_created_at, 'courier_name', o.courier_name, 'courier_order_status', o.courier_order_status,
      'closed', coalesce(case when o.courier_order_status ilike '%returned%' then o.return_success_at end, o.delivered_at, o.return_success_at, o.logistics_status_at),
      'attempts', o.delivery_attempt_count, 'fail', nullif(o.latest_fail_reason, ''), 'matched_province', o.matched_province, 'matched_city', coalesce(nullif(o.matched_city, ''), o.city),
      'parcel_weight_kg', o.parcel_weight_kg, 'dex_billed_fee', o.dex_billed_fee, 'total', c.raw_data->>'total_price', 'edited', ov.ok,
      'items', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('variant_id', li->'variant_id', 'product_id', coalesce(nullif(li->'product_id', 'null'::jsonb), li->'shopify_product_id'), 'sku', li->'sku', 'title', li->'title', 'variant_title', li->'variant_title', 'quantity', li->'quantity', 'price', li->'price', 'discount', li->'discount')))
                from jsonb_array_elements(case when ov.ok then o.line_items_override when jsonb_typeof(c.raw_data->'line_items') = 'array' then c.raw_data->'line_items' else '[]'::jsonb end) li)
    ) as x
    from shopify_orders_cache c
    left join order_statuses o on o.order_id = c.id and o.store_id = c.store_id
    cross join lateral (select case when jsonb_typeof(o.line_items_override) = 'array' then jsonb_array_length(o.line_items_override) > 0 else false end as ok) ov
    where c.store_id = p_store and coalesce(c.created_at, o.package_created_at) >= p_from and not (coalesce(c.quota_hidden, false) and o.dex_tracking_number is null)
  ) t
$fn$;
REVOKE ALL ON FUNCTION public.profit_orders(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.profit_orders(uuid, timestamptz) TO service_role;

-- Meta spend per ad per day. ad_id '0' = spend Meta reports for the account but for no ad (deleted ads).
CREATE TABLE IF NOT EXISTS public.meta_ad_daily (store_id uuid not null references stores(id) on delete cascade, act text not null, ad_id text not null, day date not null, spend numeric not null default 0,
  ad_name text, adset_id text, campaign_id text, campaign_name text, primary key (store_id, act, ad_id, day));
CREATE INDEX IF NOT EXISTS meta_ad_daily_day_idx ON public.meta_ad_daily (store_id, act, day);
-- which days are saved (from_day .. to_day, without a gap)
CREATE TABLE IF NOT EXISTS public.meta_ad_sync (store_id uuid not null references stores(id) on delete cascade, act text not null, from_day date not null, to_day date not null, currency text, synced_at timestamptz not null default now(), primary key (store_id, act));
ALTER TABLE public.meta_ad_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meta_ad_sync ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meta_ad_daily, public.meta_ad_sync TO service_role;

CREATE OR REPLACE FUNCTION public.profit_ad_days(p_store uuid, p_act text, p_from date, p_to date)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $fn$
  select jsonb_build_object(
    'ads', coalesce((select jsonb_object_agg(ad_id, jsonb_build_object('name', ad_name, 'adset', adset_id, 'campaign', campaign_id, 'campaign_name', campaign_name)) from (select distinct on (ad_id) ad_id, ad_name, adset_id, campaign_id, campaign_name from meta_ad_daily where store_id = p_store and act = p_act and day between p_from and p_to order by ad_id, day desc) a), '{}'::jsonb),
    'rows', coalesce((select jsonb_agg(jsonb_build_array(ad_id, day, spend)) from meta_ad_daily where store_id = p_store and act = p_act and day between p_from and p_to and spend > 0), '[]'::jsonb))
$fn$;
REVOKE ALL ON FUNCTION public.profit_ad_days(uuid, text, date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.profit_ad_days(uuid, text, date, date) TO service_role;
DROP FUNCTION IF EXISTS public.profit_parcels(uuid, timestamptz, timestamptz);
NOTIFY pgrst, 'reload schema';
-- Rollback: DROP FUNCTION public.profit_orders(uuid, timestamptz); DROP FUNCTION public.profit_ad_days(uuid, text, date, date); DROP TABLE public.meta_ad_daily, public.meta_ad_sync;
