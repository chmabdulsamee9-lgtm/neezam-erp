-- Profit/Loss (2026-12-19): the product of a Meta ad, found by the product link inside the ad (worker profit.js linkAds).
-- Hand-picked products stay in meta_ad_products and win. Only the worker (service key) reads and writes it.
CREATE TABLE IF NOT EXISTS public.meta_ad_links (store_id uuid not null references stores(id) on delete cascade, ad_id text not null, product_id text, is_foreign boolean not null default false, url text, checked_at timestamptz not null default now(), primary key (store_id, ad_id));
ALTER TABLE public.meta_ad_links ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meta_ad_links TO service_role;
NOTIFY pgrst, 'reload schema';
-- Rollback: DROP TABLE public.meta_ad_links;

-- Profit/Loss settings per store: tax on the ad spend (%), a fee per delivered order (e.g. the advertiser's)
CREATE TABLE IF NOT EXISTS public.profit_settings (store_id uuid primary key references stores(id) on delete cascade, meta_tax_pct numeric not null default 0, delivered_fee numeric not null default 0, updated_at timestamptz not null default now());
ALTER TABLE public.profit_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profit_settings TO service_role;
NOTIFY pgrst, 'reload schema';
-- Rollback: DROP TABLE public.profit_settings;
