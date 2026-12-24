-- Profit/Loss (2026-12-19): an ad in one store's ad account can sell another store's products (KhasWall's ads run in DoctorSaba's
-- account). target_store_id = the store whose verified domain the ad links to; handles = the products in the ad's links.
ALTER TABLE public.meta_ad_links ADD COLUMN IF NOT EXISTS target_store_id uuid references stores(id) on delete set null;
ALTER TABLE public.meta_ad_links ADD COLUMN IF NOT EXISTS handles text[];
CREATE INDEX IF NOT EXISTS meta_ad_links_target_idx ON public.meta_ad_links (target_store_id) WHERE target_store_id IS NOT NULL;
UPDATE public.meta_ad_links l SET target_store_id = s.id, is_foreign = true, product_id = null,
  handles = case when l.url ~ '/products/' then array[lower(substring(l.url from '/products/([^/?#]+)'))] else '{}'::text[] end
FROM public.stores s
WHERE s.custom_domain_status = 'active' AND s.id <> l.store_id AND lower(s.custom_domain) = regexp_replace(lower(substring(l.url from '^https?://([^/:?#]+)')), '^www\.', '');
NOTIFY pgrst, 'reload schema';
-- Rollback: ALTER TABLE public.meta_ad_links DROP COLUMN target_store_id, DROP COLUMN handles;
