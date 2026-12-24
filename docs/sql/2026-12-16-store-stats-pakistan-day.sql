-- 2026-12-16: master dashboard Today / Yesterday counted the UTC day (05:00 PKT to 05:00 PKT).
-- get_store_stats now uses the Pakistan day (midnight Asia/Karachi), like dashboard_stats. Only the day boundary changes;
-- everything else in the function (signature, grants, security) is kept, so the live definition is edited in place.
do $$
declare d text;
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'get_store_stats';
  if position('date_trunc(''day'', now())' in d) = 0 then
    raise notice 'get_store_stats already uses another day boundary: nothing changed';
    return;
  end if;
  d := replace(d, 'date_trunc(''day'', now())', '((timezone(''Asia/Karachi'', now()))::date::timestamp at time zone ''Asia/Karachi'')');
  execute d;
end $$;
