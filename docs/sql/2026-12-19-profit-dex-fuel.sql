-- Profit/Loss: DEX fuel % for a store whose DEX rate card has no fuel (DEX bills fuel apart from its statement). 2026-12-19
ALTER TABLE public.profit_settings ADD COLUMN IF NOT EXISTS dex_fuel_pct numeric NOT NULL DEFAULT 0;
-- Doctor Rubina: 13%, the same as in the report "Doctor-Rubina-DEX-Report-v5.xlsx"
UPDATE public.profit_settings SET dex_fuel_pct = 13 WHERE store_id = '9d504f91-1362-4530-9372-ca7c2c7046dc';
NOTIFY pgrst, 'reload schema';
-- Rollback: ALTER TABLE public.profit_settings DROP COLUMN dex_fuel_pct;
