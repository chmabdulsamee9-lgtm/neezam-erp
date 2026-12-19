-- Profit/Loss report (2026-12-19): the booked parcels of a store in a period with only the fields the report needs, in one call.
-- (Reading the orders in chunks from the worker ran into the limit on calls per request for stores with thousands of parcels.)
CREATE OR REPLACE FUNCTION public.profit_parcels(p_store uuid, p_from timestamptz, p_to timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $fn$
  select coalesce(jsonb_agg(jsonb_build_object(
    'order_id', o.order_id, 'courier_name', o.courier_name, 'courier_order_status', o.courier_order_status, 'package_created_at', o.package_created_at,
    'matched_province', o.matched_province, 'matched_city', o.matched_city, 'parcel_weight_kg', o.parcel_weight_kg, 'dex_billed_fee', o.dex_billed_fee,
    'found', c.id is not null, 'total', c.raw_data->>'total_price', 'edited', ov.ok,
    'items', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('variant_id', li->'variant_id', 'product_id', coalesce(nullif(li->'product_id', 'null'::jsonb), li->'shopify_product_id'), 'sku', li->'sku', 'title', li->'title', 'variant_title', li->'variant_title', 'quantity', li->'quantity', 'price', li->'price', 'discount', li->'discount')))
              from jsonb_array_elements(case when ov.ok then o.line_items_override when jsonb_typeof(c.raw_data->'line_items') = 'array' then c.raw_data->'line_items' else '[]'::jsonb end) li)
  )), '[]'::jsonb)
  from order_statuses o
  left join shopify_orders_cache c on c.id = o.order_id and c.store_id = o.store_id
  cross join lateral (select case when jsonb_typeof(o.line_items_override) = 'array' then jsonb_array_length(o.line_items_override) > 0 else false end as ok) ov
  where o.store_id = p_store and o.dex_tracking_number is not null and o.package_created_at >= p_from and o.package_created_at < p_to
$fn$;
REVOKE ALL ON FUNCTION public.profit_parcels(uuid, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.profit_parcels(uuid, timestamptz, timestamptz) TO service_role;
NOTIFY pgrst, 'reload schema';
-- Rollback: DROP FUNCTION public.profit_parcels(uuid, timestamptz, timestamptz);
