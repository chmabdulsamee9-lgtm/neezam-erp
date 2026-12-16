-- 2026-12-16: supplier stores on resellers.eneezam.com (Daraz-style store page per supplier).
-- The store's public face is its own store name / tagline / logo / banner, set by the supplier. Business name, phone,
-- email, CNIC and bank stay private: a store without a store name shows as "Supplier <REF>".
alter table mk_suppliers
  add column if not exists store_name text,
  add column if not exists store_tagline text,
  add column if not exists store_logo text,
  add column if not exists store_banner text;

-- lowest unit rate (the last tier: a bigger quantity never costs more), for "price low / high" sorting
alter table mk_products
  add column if not exists min_price numeric generated always as (((tiers -> -1) ->> 'price')::numeric) stored;

create index if not exists mk_products_supplier_active_idx on mk_products (supplier_id, status, admin_hidden);
create index if not exists mk_products_min_price_idx on mk_products (min_price);
notify pgrst, 'reload schema';
