-- Runs the AI mentions 30-minute job once now (collects finished answers from Bright Data). Same call the schedule makes.
do $$ declare c text; begin
  select command into c from cron.job where jobname = 'oneview-ai-visibility';
  if c is not null then execute c; end if;
end $$;
select 'collect requested' as result;
