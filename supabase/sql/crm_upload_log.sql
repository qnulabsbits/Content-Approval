-- One row per Excel row imported through CRM > Import leads from Excel. Safe to run twice.
create table if not exists public.crm_upload_log (
  id bigserial primary key,
  uploaded_at timestamptz not null default now(),
  uploaded_by text default '',
  batch_id text,
  file_name text default '',
  row_no int,
  lead_name text default '',
  company text default '',
  email text default '',
  phone text default '',
  lead_generator text default '',
  owner text default '',
  status text,            -- created | duplicate | failed | invalid | not selected
  zoho_id text default '',
  message text default ''
);
create index if not exists crm_upload_log_at on public.crm_upload_log (uploaded_at desc);
alter table public.crm_upload_log enable row level security;
drop policy if exists crm_upload_log_read on public.crm_upload_log;
create policy crm_upload_log_read on public.crm_upload_log for select to authenticated using (true);
drop policy if exists crm_upload_log_insert on public.crm_upload_log;
create policy crm_upload_log_insert on public.crm_upload_log for insert to authenticated with check (true);
