-- Check that the scheduled-posts job runs and social-publish answers it (read-only)
select j.jobname, d.status, d.start_time from cron.job_run_details d join cron.job j on j.jobid = d.jobid
where j.jobname = 'oneview-social-schedule' order by d.start_time desc limit 3;
select id, status_code, left(content::text, 120) as content, created from net._http_response
where created > now() - interval '15 minutes' order by id desc limit 6;
select count(*) as scheduled_rows from public.social_schedule;
