-- Check that the scheduled-posts job runs and social-publish answers it (read-only)
select
  (select json_agg(x) from (select d.status, d.start_time from cron.job_run_details d join cron.job j on j.jobid = d.jobid
     where j.jobname = 'oneview-social-schedule' order by d.start_time desc limit 3) x) as runs,
  (select json_agg(y) from (select status_code, left(content::text, 90) as content, created from net._http_response
     where created > now() - interval '12 minutes' and content::text like '%background%' order by id desc limit 4) y) as answers;
