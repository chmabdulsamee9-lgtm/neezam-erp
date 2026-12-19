-- 2026-12-19: DoctorSaba, Bloomvera, Doctor Rubina: delivery Rs 200, free from Rs 1,400 (user's request).
-- Before: DoctorSaba + Bloomvera flat_fee 0, free_shipping {enabled:true,min_subtotal:0} (everything free), default weight 500, no rules; Doctor Rubina {} (never set).
update stores set shipping_settings = '{"version":1,"default_weight_grams":500,"flat_fee":200,"free_shipping":{"enabled":true,"min_subtotal":1400},"rules":[]}'::jsonb
where id in ('03535442-2d5d-4da7-b24c-876e1e52ef57','a1de72dd-e807-4468-b2f6-01bbbf4ac78b','9d504f91-1362-4530-9372-ca7c2c7046dc')
returning store_name, shipping_settings::text;
