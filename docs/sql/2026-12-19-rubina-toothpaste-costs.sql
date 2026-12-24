-- Doctor Rubina toothpaste (NHTP..NHTP4): 80 a tube + 10 packing a parcel (user, 2026-12-19), for past orders too. A return loses only the packing.
-- Before: cost_price/return_value 160/120, 280/240, 400/360, 520/480 (from 2026-08-11); components NHTP 80+10, NHTP2 240+40, NHTP3 360+40, NHTP4 480+40.
with v(sku, cost, pack) as (values ('NHTP',80,10), ('NHTP2',160,10), ('NHTP3',240,10), ('NHTP4',320,10)),
before as (
  select string_agg(sku || ' ' || cost_price || '/' || coalesce(return_value::text, '-') || ' ' || effective_from || ' saved ' || updated_at::timestamp(0), '; ' order by sku, effective_from) t
  from product_costs where store_id = '9d504f91-1362-4530-9372-ca7c2c7046dc' and sku in (select sku from v)
), c as (
  update product_costs p set cost_price = v.cost + v.pack, return_value = v.cost, updated_at = now()
  from v where p.store_id = '9d504f91-1362-4530-9372-ca7c2c7046dc' and p.sku = v.sku returning 1
), k as (
  insert into product_cost_components (store_id, sku, component_name, cost_price, updated_at)
  select '9d504f91-1362-4530-9372-ca7c2c7046dc'::uuid, sku, n, case n when 'component_1' then cost else pack end, now() from v cross join (values ('component_1'), ('component_2')) x(n)
  on conflict (store_id, sku, component_name) do update set cost_price = excluded.cost_price, updated_at = now() returning 1
)
select 'costs ' || (select count(*) from c) || ', components ' || (select count(*) from k) || ', before: ' || (select t from before) as r;
