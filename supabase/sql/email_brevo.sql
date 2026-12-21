-- Email module (Brevo): activity log of every campaign saved, tested, scheduled, sent or deleted from One View.
-- Written only by the brevo function (service role). Safe to run twice.
create table if not exists public.email_campaign_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  by_email text default '',
  action text default '',
  campaign_id bigint,
  campaign_name text default '',
  detail text default ''
);
alter table public.email_campaign_log enable row level security;
drop policy if exists email_campaign_log_read on public.email_campaign_log;
create policy email_campaign_log_read on public.email_campaign_log for select to authenticated using (true);
