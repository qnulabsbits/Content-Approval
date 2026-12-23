-- LinkedIn approved automatic replies: run social-publish's auto_reply_tick every 4 hours (UTC minute 17).
-- Copies the working One View scheduler command (oneview-mail-tick) and points it at social-publish with the right body.
-- It does nothing until someone switches a reply type to automatic in Social Media -> Comments -> LinkedIn -> Reply types.
select cron.unschedule(jobname) from cron.job where jobname = 'oneview-li-autoreply';
select cron.schedule('oneview-li-autoreply', '17 */4 * * *',
  regexp_replace(replace(command, 'weekly-reports-cron', 'social-publish'),
                 'body\s*:=\s*''[^'']*''(::jsonb)?', 'body := ''{"action":"auto_reply_tick"}''::jsonb'))
from cron.job where jobname = 'oneview-mail-tick';
select jobname, schedule, active,
       regexp_replace(command, '(Bearer\s+)[A-Za-z0-9._-]+', '\1***', 'g') as command_masked
from cron.job where jobname = 'oneview-li-autoreply';
