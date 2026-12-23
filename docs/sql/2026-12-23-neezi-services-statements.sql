-- Neezi Ads / CS Support: statements that close every Tuesday and Friday, and the bank accounts brands pay into
-- (user 2026-12-23). Needs the two earlier neezi-services files. Additive, safe to run twice. Service role only.
begin;
create table if not exists public.svc_accounts (
  id uuid primary key default gen_random_uuid(),
  bank text not null, title text not null, account text, iban text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index if not exists svc_accounts_default on public.svc_accounts (is_default) where is_default;
alter table public.svc_accounts enable row level security;
revoke all on public.svc_accounts from anon, authenticated;
grant all on public.svc_accounts to service_role;
-- starts with the account the brands saw until now (the plan checkout's)
insert into public.svc_accounts (bank, title, account, iban, is_default)
  select b.bank_details->>'bank', b.bank_details->>'title', nullif(b.bank_details->>'account', ''), nullif(b.bank_details->>'iban', ''), true
  from public.billing_settings b where b.id = 1 and coalesce(b.bank_details->>'bank', '') <> '' and coalesce(b.bank_details->>'title', '') <> ''
    and not exists (select 1 from public.svc_accounts);

alter table public.svc_stores add column if not exists account_id uuid references public.svc_accounts(id) on delete set null; -- null = the default
alter table public.svc_payments add column if not exists period_start date;  -- marked paid on this statement; null = the oldest unpaid first

-- first day (PKT) of the statement a moment falls in: Sat-Tue closes on Tuesday, Wed-Fri on Friday
create or replace function public.svc_cycle(p_at timestamptz) returns date language sql immutable as $fn$
  select x.d - (case when extract(dow from x.d) in (3,4,5) then extract(dow from x.d)::int - 3 else (extract(dow from x.d)::int + 1) % 7 end)
  from (select ((p_at at time zone 'UTC') + interval '5 hours')::date as d) x
$fn$;

-- fees per statement and every counted payment, as one value (no row limit); shared/svc-core.js settles them
create or replace function public.svc_ledger(p_store uuid default null) returns jsonb language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'fees', coalesce((select jsonb_agg(f) from (select store_id, service, svc_cycle(event_at) as period_start, count(*) as orders, sum(fee) as fee
      from svc_charges where p_store is null or store_id = p_store group by 1, 2, 3) f), '[]'),
    'payments', coalesce((select jsonb_agg(p) from (select store_id, service, method, amount, ref, paid_on, period_start, created_at
      from svc_payments where status = 'confirmed' and (p_store is null or store_id = p_store)) p), '[]'))
$fn$;
revoke all on function public.svc_cycle(timestamptz), public.svc_ledger(uuid) from public, anon, authenticated;
grant execute on function public.svc_cycle(timestamptz), public.svc_ledger(uuid) to service_role;
commit;
notify pgrst, 'reload schema';
-- ROLLBACK: drop function public.svc_ledger(uuid), public.svc_cycle(timestamptz); alter table public.svc_payments drop column period_start;
--           alter table public.svc_stores drop column account_id; drop table public.svc_accounts;
