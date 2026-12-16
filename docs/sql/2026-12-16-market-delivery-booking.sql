-- Wholesale market (user 2026-12-16): delivery as one figure (NeX rate + fuel + VAT + eNeezam margin), 4% e-commerce tax,
-- supplier confirms / cancels, Print AWB books the parcel on NeX (pickup = supplier), DEX webhook moves the order.
-- Additive, safe to run twice. Worker: market.js, shared/market-core.js.
alter table public.mk_settings add column if not exists delivery_fixed_rs numeric not null default 0;   -- per parcel, may be negative (eNeezam pays)
alter table public.mk_settings add column if not exists ecommerce_tax_pct numeric not null default 4;
alter table public.mk_settings add column if not exists collect_tax boolean not null default true;

alter table public.mk_orders add column if not exists ecommerce_tax_pct numeric not null default 0;
alter table public.mk_orders add column if not exists ecommerce_tax numeric not null default 0;
alter table public.mk_orders add column if not exists cancel_reason text;
alter table public.mk_orders add column if not exists confirmed_at timestamptz;
alter table public.mk_orders add column if not exists cancelled_at timestamptz;
alter table public.mk_orders add column if not exists booked_at timestamptz;
alter table public.mk_orders add column if not exists delivered_at timestamptz;

-- new steps: booked (AWB printed, NeX "Ready to ship") and returned
alter table public.mk_orders drop constraint if exists mk_orders_status_check;
alter table public.mk_orders add constraint mk_orders_status_check
  check (status in ('placed', 'confirmed', 'booked', 'dispatched', 'delivered', 'returned', 'cancelled'));

-- the DEX webhook finds a parcel by its package code inside parcels
create index if not exists mk_orders_parcels_gin on public.mk_orders using gin (parcels jsonb_path_ops);

notify pgrst, 'reload schema';
select delivery_markup_pct, delivery_fixed_rs, ecommerce_tax_pct, collect_tax, commission_pct,
  (select count(*) from public.mk_orders) as orders,
  (select coalesce(max(order_no), 0) from public.mk_orders) as last_order_no
from public.mk_settings;
