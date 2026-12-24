-- Read-only report: parcels still on the way more than 7 days after booking, by store and courier status. Changes nothing.
select string_agg(l, E'\n' order by l) from (
 select s.store_name||' | '||o.courier_order_status||' | '||count(*)||' | since '||min(o.package_created_at)::date||' | picked up '||count(o.pickup_success_at)||' | last news over 14 days ago '||count(*) filter (where o.logistics_status_at < now()-interval '14 days') l
 from order_statuses o join stores s on s.id=o.store_id
 where o.dex_tracking_number is not null and o.package_created_at < now()-interval '7 days' and s.store_name not ilike 'test%'
  and o.courier_order_status !~* 'cancel|return|lost|damaged|^delivered$'
 group by s.store_name, o.courier_order_status) q;
