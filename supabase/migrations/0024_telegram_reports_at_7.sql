select cron.alter_job(
  jobid,
  command := replace(command, 'between 8 and 10', 'between 7 and 9')
)
from cron.job
where jobname = 'novigo-telegram-reports'
  and position('between 8 and 10' in command) > 0;
