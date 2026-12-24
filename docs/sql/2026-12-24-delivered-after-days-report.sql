-- Read-only report: of the parcels still on the way N days after booking (not delivered, no return started), how many were delivered in
-- the end. Parcels booked 25 to 120 days ago, so nearly all of them are over. Changes nothing.
with ev as (
 select order_id, min(event_time) filter (where courier_order_status in ('Return pending','Returned')) rt,
  min(event_time) filter (where courier_order_status='Delivery Attempt Failed') fl from dex_tracking_events group by 1
), b as (
 select s.store_name nm, o.courier_order_status cs, o.package_created_at t0,
  extract(epoch from o.delivered_at-o.package_created_at)/86400 dl,
  extract(epoch from least(ev.rt, o.return_success_at)-o.package_created_at)/86400 rt,
  extract(epoch from ev.fl-o.package_created_at)/86400 fl, ev.rt is not null has_ev
 from order_statuses o join stores s on s.id=o.store_id left join ev on ev.order_id::text=o.order_id::text
 where o.dex_tracking_number is not null and o.package_created_at between now()-interval '120 days' and now()-interval '25 days'
  and o.courier_order_status not in ('Canceled','Ready to ship','Pickup Failed') and s.store_name not ilike 'test%'
), c as (
 select coalesce(nm,'ALL') nm, n, count(*) sent, count(*) filter (where cs='Delivered') del,
  count(*) filter (where op) op, count(*) filter (where op and cs='Delivered') opd, count(*) filter (where op and cs in ('Returned','Return pending')) opr,
  count(*) filter (where op and fl<=n) f, count(*) filter (where op and fl<=n and cs='Delivered') fd
 from (select b.*, n, (coalesce(case when cs='Delivered' then dl end,999)>n and coalesce(rt,999)>n) op from b cross join unnest(array[3,4,5,6,7,8,9,10,12,14]) n) x
 group by grouping sets ((nm,n),(n))
)
select string_agg(l, E'\n' order by nm<>'ALL', nm, n) from (
 select nm, n, nm||' day '||n||': sent '||sent||' delivered '||del||' | open '||op||' delivered '||opd||' returned '||opr||' pct '||coalesce(round(100.0*opd/nullif(op,0))::text,'-')||' | with a failed attempt '||f||' delivered '||fd||' pct '||coalesce(round(100.0*fd/nullif(f,0))::text,'-') l from c
 union all select 'zz',0,'returns with event '||count(*) filter (where cs in ('Returned','Return pending') and has_ev)||' of '||count(*) filter (where cs in ('Returned','Return pending'))||', first event '||(select min(event_time)::date from dex_tracking_events)||', delivered without date '||count(*) filter (where cs='Delivered' and dl is null) from b
) q;
