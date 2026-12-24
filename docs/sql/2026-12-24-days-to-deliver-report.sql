-- Read-only report: days from order to delivery per store, last 60 days. Changes nothing.
with b as (
 select s.store_name nm, extract(epoch from now()-c.created_at)/86400 age, o.courier_order_status cs, o.pickup_success_at pk,
  extract(epoch from o.package_created_at-c.created_at)/86400 bk,
  extract(epoch from o.delivered_at-c.created_at)/86400 dl, extract(epoch from o.delivered_at-o.package_created_at)/86400 dc,
  extract(epoch from o.return_success_at-c.created_at)/86400 rt,
  case when o.courier_order_status='Return pending' then extract(epoch from o.logistics_status_at-c.created_at)/86400 end rp
 from order_statuses o join shopify_orders_cache c on c.id=o.order_id and c.store_id=o.store_id join stores s on s.id=o.store_id
 where o.dex_tracking_number is not null and c.created_at > now()-interval '60 days' and s.store_name not ilike 'test%'
), g as (
 select coalesce(nm,'ALL') nm, count(*) n, count(*) filter (where age<=30) n30, round(max(age)) old,
  count(*) filter (where cs='Delivered') d, count(*) filter (where cs='Returned') r, count(rp) p,
  count(*) filter (where cs not in ('Canceled','Ready to ship','Pickup Failed')) w,
  round(avg(bk)::numeric,1) bk, round(avg(dc) filter (where cs='Delivered')::numeric,1) dc,
  round(avg(dl) filter (where cs='Delivered')::numeric,1) av, round((percentile_cont(0.5) within group (order by dl) filter (where cs='Delivered'))::numeric,1) md, round((percentile_cont(0.9) within group (order by dl) filter (where cs='Delivered'))::numeric,1) p90,
  round(100.0*count(*) filter (where cs='Delivered' and dl<=3)/nullif(count(*) filter (where cs='Delivered'),0)) d3,
  round(100.0*count(*) filter (where cs='Delivered' and dl<=4)/nullif(count(*) filter (where cs='Delivered'),0)) d4,
  round(100.0*count(*) filter (where cs='Delivered' and dl<=5)/nullif(count(*) filter (where cs='Delivered'),0)) d5,
  round(100.0*count(*) filter (where cs='Delivered' and dl<=7)/nullif(count(*) filter (where cs='Delivered'),0)) d7,
  round(100.0*count(*) filter (where cs='Delivered' and dl<=10)/nullif(count(*) filter (where cs='Delivered'),0)) d10,
  round(avg(rt) filter (where cs='Returned')::numeric,1) ra, round(avg(rp)::numeric,1) rpa,
  count(*) filter (where age>=15 and cs='Delivered') md_n, round(avg(dl) filter (where age>=15 and cs='Delivered')::numeric,1) mav
 from b group by grouping sets ((nm),())
)
select 'Z'||concat_ws('/',nm,'n'||n,'30d'||n30,'old'||old,'D'||d,'R'||r,'P'||p,'W'||w,'bk'||bk,'dc'||dc,'av'||av,'md'||md,'p90_'||p90,'d3_'||d3,'d4_'||d4,'d5_'||d5,'d7_'||d7,'d10_'||d10,'ret'||ra,'rp'||rpa,'mat'||md_n,'mav'||mav) r from g order by n desc