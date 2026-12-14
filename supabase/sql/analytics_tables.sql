-- Analytics Hub: GA4, Search Console, LinkedIn, X
-- Run once in the Supabase SQL Editor.

-- One row per source, day and metric (totals for that day)
create table if not exists public.analytics_daily (
  source text not null,            -- ga4 | gsc | linkedin | x
  metric_date date not null,
  metric text not null,            -- e.g. sessions, users, clicks, impressions, reactions
  value numeric not null default 0,
  primary key (source, metric_date, metric)
);

-- Snapshot of the top items for the last 28 days (replaced on every sync)
create table if not exists public.analytics_top (
  id bigserial primary key,
  source text not null,
  kind text not null,              -- page | channel | country | keyevent | query | device | post
  rank int not null default 0,
  label text not null default '',
  v1 numeric default 0, v2 numeric default 0, v3 numeric default 0, v4 numeric default 0,
  url text default '',
  period_end date,
  synced_at timestamptz default now()
);
create index if not exists analytics_top_idx on public.analytics_top (source, kind, rank);

create table if not exists public.analytics_sync_log (
  id bigserial primary key,
  source text not null,
  status text not null,            -- ok | error | not_configured
  message text default '',
  ran_at timestamptz default now()
);

alter table public.analytics_daily enable row level security;
alter table public.analytics_top enable row level security;
alter table public.analytics_sync_log enable row level security;

drop policy if exists analytics_daily_read on public.analytics_daily;
create policy analytics_daily_read on public.analytics_daily for select to authenticated using (true);
drop policy if exists analytics_top_read on public.analytics_top;
create policy analytics_top_read on public.analytics_top for select to authenticated using (true);
drop policy if exists analytics_log_read on public.analytics_sync_log;
create policy analytics_log_read on public.analytics_sync_log for select to authenticated using (true);
-- No write policies: only the edge function (service role) writes.
