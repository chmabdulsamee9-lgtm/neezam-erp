-- Profit/Loss (2026-12-24): profit_orders also returns the parcel's line of the NeX statement (paid or not, COD and the charges),
-- so the page shows what the statement really took instead of the rate card. Read only, nothing else changed.
-- Rollback: run 2026-12-24-profit-orders-source-and-payment.sql again.
CREATE OR REPLACE FUNCTION public.profit_orders(p_store uuid, p_from timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $fn$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', c.id, 'no', coalesce(nullif(o.manual_order_number, ''), c.order_number, c.raw_data->>'name'), 'created', coalesce(c.created_at, o.package_created_at),
      'status', o.status, 'reason', nullif(o.cancellation_reason, ''), 'shop_cancelled', coalesce(c.raw_data->>'cancelled_at', '') <> '',
      'booked', o.dex_tracking_number is not null, 'tracking', o.dex_tracking_number, 'package_created_at', o.package_created_at, 'courier_name', o.courier_name, 'courier_order_status', o.courier_order_status,
      'closed', coalesce(case when o.courier_order_status ilike '%returned%' then o.return_success_at end, o.delivered_at, o.return_success_at, o.logistics_status_at),
      'attempts', o.delivery_attempt_count, 'fail', nullif(o.latest_fail_reason, ''), 'matched_province', o.matched_province, 'matched_city', coalesce(nullif(o.matched_city, ''), o.city),
      'parcel_weight_kg', o.parcel_weight_kg, 'dex_billed_fee', o.dex_billed_fee, 'total', c.raw_data->>'total_price', 'edited', ov.ok,
      'attr', case when so.attribution is not null then so.attribution - 'ip_geo' end, 'landing', c.raw_data->>'landing_site',
      'nex_paid', exists (select 1 from nex_statement_lines l join nex_statements n on n.id = l.statement_id where l.store_id = p_store and l.order_id::text = c.id::text and n.status = 'released'),
      'nex_line', (select jsonb_build_object('paid', n.status = 'released', 'status', l.status, 'cod', l.cod_amount, 'f', jsonb_build_array(l.shipping_fee, l.fuel_adjustment, l.vat, l.income_tax, l.sales_tax))
                   from nex_statement_lines l join nex_statements n on n.id = l.statement_id where l.store_id = p_store and l.order_id::text = c.id::text order by n.created_at desc limit 1),
      'items', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('variant_id', li->'variant_id', 'product_id', coalesce(nullif(li->'product_id', 'null'::jsonb), li->'shopify_product_id'), 'sku', li->'sku', 'title', li->'title', 'variant_title', li->'variant_title', 'quantity', li->'quantity', 'price', li->'price', 'discount', li->'discount')))
                from jsonb_array_elements(case when ov.ok then o.line_items_override when jsonb_typeof(c.raw_data->'line_items') = 'array' then c.raw_data->'line_items' else '[]'::jsonb end) li)
    ) as x
    from shopify_orders_cache c
    left join order_statuses o on o.order_id = c.id and o.store_id = c.store_id
    left join store_orders so on so.store_id = c.store_id and so.id::text = c.id::text
    cross join lateral (select case when jsonb_typeof(o.line_items_override) = 'array' then jsonb_array_length(o.line_items_override) > 0 else false end as ok) ov
    where c.store_id = p_store and coalesce(c.created_at, o.package_created_at) >= p_from and not (coalesce(c.quota_hidden, false) and o.dex_tracking_number is null)
  ) t
$fn$;
REVOKE ALL ON FUNCTION public.profit_orders(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.profit_orders(uuid, timestamptz) TO service_role;
NOTIFY pgrst, 'reload schema';
