-- CRM updates from One View (Add update / Paste updates in the CRM Dashboard)

-- Zoho access token, kept for its hour of life so One View does not ask Zoho for a new one on every update
-- (Zoho allows only a few new tokens every 10 minutes). Only the server functions can read it.
create table if not exists public.zoho_token_cache (
  id text primary key,
  token text not null,
  expires_at timestamptz not null
);
alter table public.zoho_token_cache enable row level security;
revoke all on public.zoho_token_cache from anon, authenticated;

-- Who added which update to which lead or deal
create table if not exists public.crm_update_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  by_email text,
  by_name text,
  module text,
  record_id text,
  record_name text,
  text text,
  changes jsonb,
  result text,
  message text
);
alter table public.crm_update_log enable row level security;
revoke insert, update, delete on public.crm_update_log from anon, authenticated;
drop policy if exists crm_update_log_read on public.crm_update_log;
create policy crm_update_log_read on public.crm_update_log for select to authenticated
  using (
    lower(by_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    or exists (select 1 from public.user_profiles p where p.id = auth.uid() and p.role in ('admin', 'cmo'))
  );
create index if not exists crm_update_log_at on public.crm_update_log (at desc);

-- Undo: what an update changed, so its author (or Admin/CMO) can take it back
alter table public.crm_update_log add column if not exists undo jsonb;
alter table public.crm_update_log add column if not exists undone_at timestamptz;
alter table public.crm_update_log add column if not exists undone_by text;
