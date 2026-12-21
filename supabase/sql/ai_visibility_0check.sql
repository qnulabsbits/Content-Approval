-- Read-only: state of the latest AI mentions checks (for troubleshooting). Changes nothing.
select r.id, r.status, r.started_at, round(extract(epoch from now() - r.started_at) / 60) as minutes,
  (select jsonb_agg(jsonb_build_object('tool', j->>'engine', 'status', j->>'status', 'bd', j->>'bd', 'snapshot', j->>'snapshot', 'count', j->>'count',
     'err', left(coalesce(j->>'error', '') || ' ' || coalesce(j->>'lastError', '') || ' ' || coalesce(j->>'note', ''), 160), 'at', j->>'at'))
   from jsonb_array_elements(r.jobs) j) as jobs,
  (select count(*) from public.ai_vis_results x where x.run_id = r.id) as answers
from public.ai_vis_runs r order by r.id desc limit 3;
