-- CRM Converted tab: approximate pipeline value per segment, and per-deal corrections.
-- Run in Supabase SQL Editor (or push to supabase/sql/ so GitHub runs it). Safe to run twice.
-- Needs public.is_oneview_admin() from oneview_mail_admin.sql.

-- Value per segment in Rs Lakh: academy, tier1, enterprise, bfsi, plus the flag _use_zoho_amount (1 = on)
create table if not exists public.crm_segment_values (
  segment text primary key,
  value_lakh numeric not null default 0,
  updated_by text default '',
  updated_at timestamptz default now()
);
insert into public.crm_segment_values (segment, value_lakh) values
  ('academy', 0), ('tier1', 0), ('enterprise', 0), ('bfsi', 0), ('defence', 0), ('psu', 0), ('intl', 0), ('_use_zoho_amount', 1)
on conflict (segment) do nothing;

-- A person's correction for one row of the Converted tab (row_key is "L<lead id>" or "D<deal id>")
create table if not exists public.crm_deal_overrides (
  row_key text primary key,
  segment text,                 -- academy | tier1 | enterprise | bfsi | defence | psu | intl (null = automatic)
  value_lakh numeric,           -- null = use the segment value
  updated_by text default '',
  updated_at timestamptz default now()
);

alter table public.crm_segment_values enable row level security;
alter table public.crm_deal_overrides enable row level security;
drop policy if exists crm_segment_values_read on public.crm_segment_values;
create policy crm_segment_values_read on public.crm_segment_values for select to authenticated using (true);
drop policy if exists crm_segment_values_write on public.crm_segment_values;
create policy crm_segment_values_write on public.crm_segment_values for all to authenticated using (public.is_oneview_admin()) with check (public.is_oneview_admin());
drop policy if exists crm_deal_overrides_read on public.crm_deal_overrides;
create policy crm_deal_overrides_read on public.crm_deal_overrides for select to authenticated using (true);
drop policy if exists crm_deal_overrides_write on public.crm_deal_overrides;
create policy crm_deal_overrides_write on public.crm_deal_overrides for all to authenticated using (public.is_oneview_admin()) with check (public.is_oneview_admin());
