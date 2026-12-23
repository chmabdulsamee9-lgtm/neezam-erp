-- Neezi Ads and CS Support as services a brand applies for (user 2026-12-23). Worker services.js.
--   svc_settings  one row per service: default fee slabs (by cart value), terms version, on/off
--   svc_stores    a brand's application: status, own (lower) rates, how it pays, the periods its orders are charged for
--   svc_charges   one row per charged order; the fee is fixed at the rate of the moment it was first counted
--   svc_payments  what was taken: from a NeX statement (method nex) or a direct transfer (submitted -> confirmed)
-- Balance of a brand = charges - confirmed payments. Additive, safe to run twice. Service-role only.
begin;
create table if not exists public.svc_settings (
  service text primary key check (service in ('ads','cs')),
  slabs jsonb not null,
  terms_version text not null default '2026-12',
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.svc_settings (service, slabs) values
  ('ads', '[{"upto":2000,"fee":100},{"upto":3999,"fee":150},{"upto":null,"fee":200}]'),
  ('cs',  '[{"upto":2000,"fee":35},{"upto":3999,"fee":50},{"upto":null,"fee":70}]')
on conflict (service) do nothing;

create table if not exists public.svc_stores (
  store_id uuid not null references public.stores(id) on delete cascade,
  service text not null references public.svc_settings(service),
  status text not null default 'submitted' check (status in ('submitted','approved','rejected','stopped')),
  slabs jsonb,                                  -- null = the default rates
  fee_free boolean not null default false,      -- on without a charge
  pay_mode text not null default 'nex' check (pay_mode in ('nex','direct')),
  periods jsonb not null default '[]',          -- [{from, to|null}]: orders received in these are charged
  note text,                                    -- the brand's message
  review_note text,
  terms_version text, terms_accepted_at timestamptz, terms_accepted_by uuid,
  requested_at timestamptz not null default now(),
  reviewed_by uuid, reviewed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (store_id, service)
);

create table if not exists public.svc_charges (
  store_id uuid not null references public.stores(id) on delete cascade,
  service text not null references public.svc_settings(service),
  order_id text not null,
  order_no text,
  event_at timestamptz not null,                -- ads: delivered at, cs: booked at
  cart numeric not null default 0,
  fee numeric not null default 0,
  created_at timestamptz not null default now(),
  primary key (store_id, service, order_id)
);
create index if not exists svc_charges_event on public.svc_charges (store_id, service, event_at desc);

create table if not exists public.svc_payments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  service text not null references public.svc_settings(service),
  method text not null check (method in ('nex','direct')),
  status text not null default 'confirmed' check (status in ('submitted','confirmed','rejected')),
  amount numeric not null check (amount > 0),
  statement_id uuid references public.nex_statements(id) on delete cascade,
  ref text, note text, paid_on date,
  created_by uuid, created_at timestamptz not null default now(),
  reviewed_by uuid, reviewed_at timestamptz
);
create index if not exists svc_payments_store on public.svc_payments (store_id, service, created_at desc);
create unique index if not exists svc_payments_statement on public.svc_payments (statement_id, service) where statement_id is not null;

-- what was held back from a released NeX statement for these services
alter table public.nex_statements add column if not exists service_fee numeric not null default 0;

do $$ declare t text; begin
  foreach t in array array['svc_settings','svc_stores','svc_charges','svc_payments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

create or replace function public.svc_fee(p_slabs jsonb, p_cart numeric) returns numeric language sql immutable as $fn$
  select coalesce((select (s->>'fee')::numeric from jsonb_array_elements(p_slabs) with ordinality x(s, i)
    where s->>'upto' is null or p_cart <= (s->>'upto')::numeric order by i limit 1), 0)
$fn$;

-- brings the charges up to date (one store, or all): a charge whose order is no longer delivered / booked goes away,
-- new ones are added at today's rate; saved fees never change
create or replace function public.svc_sync(p_store uuid default null) returns void language plpgsql security definer set search_path = public as $fn$
begin
  delete from svc_charges c using order_statuses o
  where (p_store is null or c.store_id = p_store) and o.store_id = c.store_id and o.order_id::text = c.order_id
    and case c.service when 'ads' then o.courier_order_status is distinct from 'Delivered' else o.dex_tracking_number is null end;

  insert into svc_charges (store_id, service, order_id, order_no, event_at, cart, fee)
  select s.store_id, s.service, o.order_id::text, coalesce(nullif(o.manual_order_number, ''), k.order_number::text, k.raw_data->>'name'),
    case s.service when 'ads' then o.delivered_at else o.package_created_at end, v.cart, svc_fee(coalesce(s.slabs, d.slabs), v.cart)
  from svc_stores s
  join svc_settings d on d.service = s.service
  join order_statuses o on o.store_id = s.store_id and o.order_id is not null
    and case s.service when 'ads' then o.courier_order_status = 'Delivered' and o.delivered_at is not null
        else o.dex_tracking_number is not null and o.package_created_at is not null end
  join shopify_orders_cache k on k.id = o.order_id and k.store_id = o.store_id
  cross join lateral (select case when jsonb_typeof(o.line_items_override) = 'array' and jsonb_array_length(o.line_items_override) > 0
    then (select coalesce(sum((coalesce(nullif(li->>'price', ''), '0')::numeric - coalesce(nullif(li->>'discount', ''), '0')::numeric) * coalesce(nullif(li->>'quantity', ''), '1')::numeric), 0) from jsonb_array_elements(o.line_items_override) li)
    else coalesce(nullif(k.raw_data->>'total_price', ''), '0')::numeric end as cart) v
  where (p_store is null or s.store_id = p_store) and jsonb_array_length(s.periods) > 0
    and k.created_at >= (select min((p->>'from')::timestamptz) from jsonb_array_elements(s.periods) p)
    and exists (select 1 from jsonb_array_elements(s.periods) p where k.created_at >= (p->>'from')::timestamptz and (p->>'to' is null or k.created_at < (p->>'to')::timestamptz))
  on conflict do nothing;
end $fn$;

-- charged, paid and owed per brand and service; p_until counts only charges before that moment (a NeX cycle's end)
create or replace function public.svc_balances(p_store uuid default null, p_until timestamptz default null)
returns table (store_id uuid, service text, orders bigint, charged numeric, paid_nex numeric, paid_direct numeric, waiting numeric, balance numeric)
language sql stable security definer set search_path = public as $fn$
  select s.store_id, s.service, coalesce(c.n, 0), coalesce(c.fee, 0), coalesce(p.nex, 0), coalesce(p.direct, 0), coalesce(p.waiting, 0),
    coalesce(c.fee, 0) - coalesce(p.nex, 0) - coalesce(p.direct, 0)
  from svc_stores s
  left join lateral (select count(*) n, sum(x.fee) fee from svc_charges x where x.store_id = s.store_id and x.service = s.service and (p_until is null or x.event_at < p_until)) c on true
  left join lateral (select sum(x.amount) filter (where x.status = 'confirmed' and x.method = 'nex') nex, sum(x.amount) filter (where x.status = 'confirmed' and x.method = 'direct') direct,
    sum(x.amount) filter (where x.status = 'submitted') waiting from svc_payments x where x.store_id = s.store_id and x.service = s.service) p on true
  where p_store is null or s.store_id = p_store
$fn$;

revoke all on function public.svc_fee(jsonb, numeric), public.svc_sync(uuid), public.svc_balances(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.svc_fee(jsonb, numeric), public.svc_sync(uuid), public.svc_balances(uuid, timestamptz) to service_role;

-- brands that already run Meta ads keep the Meta Ads page: on, without a charge (Master Dashboard can change it)
insert into public.svc_stores (store_id, service, status, fee_free, review_note, reviewed_at)
select id, 'ads', 'approved', true, 'Meta pehle se connected tha: bina fee ke on rakha', now() from public.stores where coalesce(meta_ad_account_id, '') <> ''
on conflict do nothing;
commit;
notify pgrst, 'reload schema';
select s.store_name, x.service, x.status, x.fee_free from public.svc_stores x join public.stores s on s.id = x.store_id order by 1;
-- ROLLBACK: drop function public.svc_sync(uuid), public.svc_balances(uuid, timestamptz), public.svc_fee(jsonb, numeric);
--           drop table public.svc_payments, public.svc_charges, public.svc_stores, public.svc_settings; alter table public.nex_statements drop column service_fee;
