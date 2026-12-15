-- 2026-12-16: address matching keeps what the customer gave (Area / Sub Area / map pin) and the landmark added to the address
alter table order_statuses
  add column if not exists address_customer_area boolean,
  add column if not exists address_customer_subarea boolean,
  add column if not exists address_customer_location boolean,
  add column if not exists address_area_from_location boolean,
  add column if not exists address_lat double precision,
  add column if not exists address_lng double precision,
  add column if not exists address_landmark text,
  add column if not exists address_landmark_kind text,
  add column if not exists address_landmark_source text,
  add column if not exists address_landmark_distance_m integer;
notify pgrst, 'reload schema';
