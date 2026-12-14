-- Daily analytics sync at 06:30 IST (01:00 UTC). Copies the working key from the existing mail tick job.
select cron.unschedule(jobname) from cron.job where jobname = 'oneview-analytics-sync';
select cron.schedule('oneview-analytics-sync', '0 1 * * *',
  replace(replace(command,'weekly-reports-cron','analytics-sync'),'{"action":"tick"}','{"action":"sync"}'))
from cron.job where jobname = 'oneview-mail-tick';
select jobname, schedule, active, left(command, 90) from cron.job where jobname = 'oneview-analytics-sync';
