-- 2026-12-16 (read only): eNeezam (native) orders - how many used the map location, area, sub area at checkout
with o as (
  select
    store_id,
    nullif(trim(coalesce(shipping_address->>'lat', shipping_address->>'latitude', '')), '') is not null as has_loc,
    nullif(trim(coalesce(shipping_address->>'area', '')), '') is not null as has_area,
    nullif(trim(coalesce(shipping_address->>'subarea', shipping_address->>'sub_area', '')), '') is not null as has_sub
  from store_orders
)
select 'ALL' as store, count(*) as orders,
  count(*) filter (where has_loc) as location, round(100.0 * count(*) filter (where has_loc) / nullif(count(*),0), 1) as location_pct,
  count(*) filter (where has_area) as area, round(100.0 * count(*) filter (where has_area) / nullif(count(*),0), 1) as area_pct,
  count(*) filter (where has_sub) as sub_area, round(100.0 * count(*) filter (where has_sub) / nullif(count(*),0), 1) as sub_area_pct,
  count(*) filter (where has_loc or has_area or has_sub) as any_one, round(100.0 * count(*) filter (where has_loc or has_area or has_sub) / nullif(count(*),0), 1) as any_pct,
  count(*) filter (where has_loc and has_area and has_sub) as all_three,
  count(*) filter (where not (has_loc or has_area or has_sub)) as none
from o
union all
select coalesce(s.store_name, o.store_id::text), count(*),
  count(*) filter (where has_loc), round(100.0 * count(*) filter (where has_loc) / nullif(count(*),0), 1),
  count(*) filter (where has_area), round(100.0 * count(*) filter (where has_area) / nullif(count(*),0), 1),
  count(*) filter (where has_sub), round(100.0 * count(*) filter (where has_sub) / nullif(count(*),0), 1),
  count(*) filter (where has_loc or has_area or has_sub), round(100.0 * count(*) filter (where has_loc or has_area or has_sub) / nullif(count(*),0), 1),
  count(*) filter (where has_loc and has_area and has_sub),
  count(*) filter (where not (has_loc or has_area or has_sub))
from o left join stores s on s.id = o.store_id
group by 1
order by 2 desc;
