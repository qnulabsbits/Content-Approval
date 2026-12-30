-- Scheduled social posts (Social Media -> Scheduled): posts uploaded from an Excel sheet, one row per channel,
-- published by social-publish's schedule_tick every 5 minutes. Safe to run twice.
create table if not exists public.social_schedule (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  created_by text,
  created_by_id uuid,
  batch text,                 -- one upload (file name and time)
  row_no int,                 -- row in the Excel sheet
  title text,
  run_at timestamptz not null,
  channel text not null check (channel in ('linkedin', 'x', 'instagram')),
  text text,
  media_url text,
  media_type text default 'image',
  status text not null default 'scheduled' check (status in ('scheduled', 'posting', 'posted', 'failed', 'cancelled')),
  attempts int not null default 0,
  permalink text,
  error text,
  posted_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists social_schedule_due on public.social_schedule (status, run_at);
create index if not exists social_schedule_batch on public.social_schedule (batch, row_no);
alter table public.social_schedule enable row level security;

-- Everyone signed in can see the schedule; only Admin and CMO can add, change or cancel posts
drop policy if exists social_schedule_read on public.social_schedule;
create policy social_schedule_read on public.social_schedule for select to authenticated using (true);
drop policy if exists social_schedule_write on public.social_schedule;
create policy social_schedule_write on public.social_schedule for all to authenticated
  using (exists (select 1 from public.user_profiles p where p.id = auth.uid() and lower(p.role) in ('admin', 'cmo')))
  with check (exists (select 1 from public.user_profiles p where p.id = auth.uid() and lower(p.role) in ('admin', 'cmo')));

-- Every 5 minutes: copy the working One View scheduler command (oneview-mail-tick) and point it at social-publish
select cron.unschedule(jobname) from cron.job where jobname = 'oneview-social-schedule';
select cron.schedule('oneview-social-schedule', '*/5 * * * *',
  regexp_replace(replace(command, 'weekly-reports-cron', 'social-publish'),
                 'body\s*:=\s*''[^'']*''(::jsonb)?', 'body := ''{"action":"schedule_tick"}''::jsonb'))
from cron.job where jobname = 'oneview-mail-tick';
select jobname, schedule, active from cron.job where jobname = 'oneview-social-schedule';
