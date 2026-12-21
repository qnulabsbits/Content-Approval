-- AI mentions: lets only one call read a check's answers at a time (the page's refresh and the 10-minute schedule can meet).
alter table public.ai_vis_runs add column if not exists collect_lock timestamptz;
select 'collect_lock ready' as result;
