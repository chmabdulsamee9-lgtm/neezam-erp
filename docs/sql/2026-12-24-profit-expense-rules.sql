-- Income Statement (2026-12-24): expenses with a rule (per delivered / booked order, % of ads, or an amount for days, a month or order
-- numbers). Takes the place of the Settings form; the values of that form are copied here. profit_settings stays as it is: the
-- live portal still reads it until the new Income Statement is there too.
-- Rollback: DROP TABLE public.profit_expenses;
CREATE TABLE IF NOT EXISTS public.profit_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  per text NOT NULL CHECK (per IN ('total', 'delivered', 'booked', 'ads')),
  unit text NOT NULL DEFAULT 'rs' CHECK (unit IN ('rs', 'pct')),
  amount numeric NOT NULL CHECK (amount > 0 AND amount <= 100000000),
  from_day date, to_day date,
  from_no bigint, to_no bigint,
  monthly boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (unit = 'rs' OR (per <> 'total' AND amount <= 100)),
  CHECK (per <> 'ads' OR (unit = 'pct' AND from_no IS NULL)),
  CHECK (from_day IS NULL OR to_day IS NULL OR from_day <= to_day),
  CHECK ((from_no IS NULL) = (to_no IS NULL) AND (from_no IS NULL OR from_no <= to_no))
);
CREATE INDEX IF NOT EXISTS profit_expenses_store ON public.profit_expenses (store_id);
ALTER TABLE public.profit_expenses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profit_expenses FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.profit_expenses TO service_role;
INSERT INTO public.profit_expenses (store_id, name, per, unit, amount)
SELECT p.store_id, v.name, v.per, v.unit, v.amount FROM public.profit_settings p
CROSS JOIN LATERAL (VALUES ('Ads tax', 'ads', 'pct', p.meta_tax_pct), ('Advertiser fee', 'delivered', 'rs', p.delivered_fee)) v(name, per, unit, amount)
WHERE v.amount > 0 AND NOT EXISTS (SELECT 1 FROM public.profit_expenses e WHERE e.store_id = p.store_id);
NOTIFY pgrst, 'reload schema';
SELECT 'Z'||s.store_name||' '||e.name||' '||e.per||' '||e.unit||' '||e.amount AS r FROM public.profit_expenses e JOIN public.stores s ON s.id = e.store_id;
