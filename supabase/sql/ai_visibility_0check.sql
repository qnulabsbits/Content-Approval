-- Read-only: state of the latest AI mentions checks and the last scheduled calls (for troubleshooting). Changes nothing.
select r.id, r.status, r.started_at, round(extract(epoch from now() - r.started_at) / 60) as minutes,
  (select jsonb_agg(jsonb_build_object('tool', j->>'engine', 'status', j->>'status', 'bd', j->>'bd', 'snapshot', j->>'snapshot', 'count', j->>'count',
     'cursor', j->>'cursor', 'stage', j->>'stage', 'err', left(coalesce(j->>'error', '') || ' ' || coalesce(j->>'lastError', '') || ' ' || coalesce(j->>'note', ''), 160), 'at', j->>'at', 'checked', j->>'checked'))
   from jsonb_array_elements(r.jobs) j) as jobs,
  (select count(*) from public.ai_vis_results x where x.run_id = r.id) as answers,
  (select jsonb_object_agg(engine || ':' || status, n) from (select engine, status, count(*) n from public.ai_vis_results x where x.run_id = r.id group by engine, status) e) as answers_by_tool,
  r.summary->'byEngine' as by_engine, r.summary->'competitors' as competitors, left(r.error, 200) as run_error,
  (select jsonb_agg(x) from (select engine, prompt, country, left(answer, 140) as answer from public.ai_vis_results x where x.run_id = r.id and x.engine = 'ai_overview' order by x.id limit 4) x) as sample_ai_overview,
  (select jsonb_agg(x) from (select id, status_code, timed_out, left(error_msg, 120) as error_msg, left(content::text, 160) as content, created from net._http_response order by id desc limit 5) x) as last_calls,
  (select left(regexp_replace(command, '(Bearer |apikey"?:? ?"?)[A-Za-z0-9._-]{20,}', '\1***', 'g'), 300) from cron.job where jobname = 'oneview-ai-visibility') as job
from public.ai_vis_runs r order by r.id desc limit 1;
