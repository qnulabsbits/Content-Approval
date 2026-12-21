-- Read-only: state of the latest AI mentions checks and the last scheduled calls (for troubleshooting). Changes nothing.
select r.id, r.status, r.started_at, round(extract(epoch from now() - r.started_at) / 60) as minutes,
  (select jsonb_agg(jsonb_build_object('tool', j->>'engine', 'status', j->>'status', 'bd', j->>'bd', 'snapshot', j->>'snapshot', 'count', j->>'count',
     'err', left(coalesce(j->>'error', '') || ' ' || coalesce(j->>'lastError', '') || ' ' || coalesce(j->>'note', ''), 160), 'at', j->>'at', 'checked', j->>'checked'))
   from jsonb_array_elements(r.jobs) j) as jobs,
  (select count(*) from public.ai_vis_results x where x.run_id = r.id) as answers,
  (select jsonb_agg(x) from (select id, status_code, left(content::text, 300) as content, created from net._http_response order by id desc limit 4) x) as last_calls,
  (select left(regexp_replace(command, '(Bearer |apikey"?:? ?"?)[A-Za-z0-9._-]{20,}', '\1***', 'g'), 300) from cron.job where jobname = 'oneview-ai-visibility') as job
from public.ai_vis_runs r order by r.id desc limit 1;
