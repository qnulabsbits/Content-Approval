-- AI mentions check (Analytics → SEO & AI search → AI mentions). Written only by the ai-visibility function (service role);
-- every signed-in user can read. Safe to run twice.
create table if not exists public.ai_vis_settings (
  id int primary key default 1 check (id = 1),
  prompts text[] not null default '{}',
  countries text[] not null default '{US,IN,GB}',
  engines text[] not null default '{chatgpt,ai_overview,ai_mode,gemini}',
  brand text default 'QNu Labs, QNu, qnulabs',
  domain text default 'qnulabs.com',
  competitors text[] not null default '{}',
  auto_monthly boolean not null default true,
  updated_at timestamptz default now(),
  updated_by text default ''
);
alter table public.ai_vis_settings enable row level security;
drop policy if exists ai_vis_settings_read on public.ai_vis_settings;
create policy ai_vis_settings_read on public.ai_vis_settings for select to authenticated using (true);

create table if not exists public.ai_vis_runs (
  id bigserial primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running',          -- running | done | failed
  by_email text default '',
  total int default 0,
  jobs jsonb not null default '[]'::jsonb,         -- one Bright Data snapshot per AI tool
  config jsonb not null default '{}'::jsonb,       -- questions, countries, tools, brand, competitors used for this check
  summary jsonb,                                   -- totals by AI tool, competitors, cited pages by country, question grid, sample answers
  error text default ''
);
create index if not exists ai_vis_runs_started_idx on public.ai_vis_runs (started_at desc);
alter table public.ai_vis_runs enable row level security;
drop policy if exists ai_vis_runs_read on public.ai_vis_runs;
create policy ai_vis_runs_read on public.ai_vis_runs for select to authenticated using (true);

create table if not exists public.ai_vis_results (
  id bigserial primary key,
  run_id bigint not null references public.ai_vis_runs(id) on delete cascade,
  engine text not null,
  country text default '',
  prompt text default '',
  status text default 'ok',                         -- ok | none (no answer shown) | error
  error text default '',
  shown boolean default false,
  mentioned boolean default false,
  cited boolean default false,
  cited_urls text[] default '{}',
  competitors text[] default '{}',
  domains text[] default '{}',
  excerpt text default '',
  answer text default '',
  created_at timestamptz not null default now()
);
create index if not exists ai_vis_results_run_idx on public.ai_vis_results (run_id);
alter table public.ai_vis_results enable row level security;
drop policy if exists ai_vis_results_read on public.ai_vis_results;
create policy ai_vis_results_read on public.ai_vis_results for select to authenticated using (true);

-- Every 10 minutes: collect finished answers and start the monthly check when it is due (copies the key from the mail tick job)
select cron.unschedule(jobname) from cron.job where jobname = 'oneview-ai-visibility';
select cron.schedule('oneview-ai-visibility', '*/10 * * * *', replace(command, 'weekly-reports-cron', 'ai-visibility'))
from cron.job where jobname = 'oneview-mail-tick';
select jobname, schedule, active from cron.job where jobname = 'oneview-ai-visibility';
