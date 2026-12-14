-- Daily CI brief v2: CC, unsubscribe (with admin/CMO approval) and the activity log.
-- Run in Supabase SQL Editor. Safe to run more than once.
-- Run AFTER daily_brief_mail.sql and oneview_mail_admin.sql (needs is_oneview_admin()).

-- 1. Recipients: per-person CC list, and unsubscribe tracking
alter table public.brief_recipients add column if not exists cc_emails text default '';
alter table public.brief_recipients add column if not exists unsub_token uuid default gen_random_uuid();
alter table public.brief_recipients add column if not exists unsub_status text default 'none';   -- none | unsubscribed
alter table public.brief_recipients add column if not exists unsub_at timestamptz;
alter table public.brief_recipients add column if not exists approved_by text default '';
alter table public.brief_recipients add column if not exists approved_at timestamptz;
update public.brief_recipients set unsub_token = gen_random_uuid() where unsub_token is null;
create unique index if not exists brief_recipients_unsub_token_idx on public.brief_recipients (unsub_token);

-- 2. Activity log: the CC list for each message
alter table public.email_log add column if not exists cc_emails text default '';

-- 3. Admin and CMO may read the daily-brief rows of the mail log, and add the "approved again" note.
--    (Everything else in email_log stays service-role only.)
drop policy if exists email_log_brief_admin_read on public.email_log;
create policy email_log_brief_admin_read on public.email_log for select to authenticated
  using (public.is_oneview_admin() and event in ('daily_brief', 'daily_brief_unsub'));
drop policy if exists email_log_brief_admin_note on public.email_log;
create policy email_log_brief_admin_note on public.email_log for insert to authenticated
  with check (public.is_oneview_admin() and event = 'daily_brief_unsub');

create index if not exists email_log_event_created_idx on public.email_log (event, created_at desc);
