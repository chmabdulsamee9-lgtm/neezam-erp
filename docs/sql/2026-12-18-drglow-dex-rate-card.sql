-- DR GLOW (store a4df4888-06c8-4f17-a9dc-5939eec5209b): own DEX rate card set to what DEX actually charges in the
-- DEX statement export (Export_Package_Overview_Statement_20261218_1953.xlsx, 3,096 parcels Jul-Dec 2026):
-- Local (Lahore) 95, rest of Punjab 140, every other region 150; no extra per half kg (0.8 kg billed at base);
-- no fuel; VAT 16% on the fee; income tax 2% + sales tax 2% of COD (DEX applies them from the 2026-09-28 cycle).
-- A return is charged the same fee ("Failed Delivery Fee"). The store had no own DEX rows before (it used the default).
delete from courier_rates where store_id = 'a4df4888-06c8-4f17-a9dc-5939eec5209b' and courier = 'dex';
insert into courier_rates (store_id, courier, region, base_fee, extra_half_kg, fuel_pct, vat_pct, income_tax_pct, sales_tax_pct, updated_at)
select 'a4df4888-06c8-4f17-a9dc-5939eec5209b', 'dex', r.region, r.fee, 0, 0, 16, 2, 2, now()
from (values ('Local', 95), ('Punjab', 140), ('Sindh', 150), ('Khyber Pakhtunkhwa', 150), ('Balochistan', 150), ('Islamabad', 150),
             ('Azad Kashmir', 150), ('Gilgit-Baltistan', 150), ('Federally Administered Tribal Areas', 150)) r(region, fee);
select region, base_fee, extra_half_kg, fuel_pct, vat_pct, income_tax_pct, sales_tax_pct from courier_rates
where store_id = 'a4df4888-06c8-4f17-a9dc-5939eec5209b' and courier = 'dex' order by base_fee, region;
