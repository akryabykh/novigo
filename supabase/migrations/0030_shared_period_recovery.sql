begin;

create table public.period_recoveries (
  user_id uuid not null references auth.users(id) on delete cascade,
  timeframe text not null check (timeframe in ('day', 'week')),
  period_start date not null,
  usage_month date not null,
  recovered_at timestamptz not null default now(),
  primary key (user_id, timeframe, period_start)
);
create index period_recoveries_month_idx on public.period_recoveries(user_id, usage_month, timeframe);
alter table public.period_recoveries enable row level security;
revoke all on public.period_recoveries from public, anon, authenticated;

-- Previously recovered individual items count as one recovered period, once per date.
insert into public.period_recoveries(user_id, timeframe, period_start, usage_month, recovered_at)
select distinct on (user_id, timeframe, period_start) user_id, timeframe, period_start, usage_month, recovered_at
from (
  select user_id, timeframe, period_start, usage_month, recovered_at from public.task_recoveries
  union all
  select user_id, timeframe, period_start, usage_month, recovered_at from public.goal_recoveries
) old where timeframe in ('day', 'week')
order by user_id, timeframe, period_start, recovered_at;

create function public.period_recovery_limits(p_time_zone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  local_today date;
  month_start date;
  previous_day date;
  previous_week date;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise exception 'invalid time zone';
  end if;
  local_today := (now() at time zone p_time_zone)::date;
  month_start := date_trunc('month', local_today::timestamp)::date;
  previous_day := local_today - 1;
  previous_week := date_trunc('week', local_today::timestamp)::date - 7;
  return (
    select jsonb_build_object(
      'monthStart', month_start,
      'day', greatest(0, 3 - count(*) filter (where timeframe = 'day' and usage_month = month_start)),
      'week', greatest(0, 1 - count(*) filter (where timeframe = 'week' and usage_month = month_start)),
      'month', (public.task_recovery_limits(p_time_zone)->>'month')::integer,
      'openedDay', exists(select 1 from public.period_recoveries where user_id = uid and timeframe = 'day' and period_start = previous_day),
      'openedWeek', exists(select 1 from public.period_recoveries where user_id = uid and timeframe = 'week' and period_start = previous_week))
    from public.period_recoveries where user_id = uid
  );
end;
$$;

create function public.correct_previous_period(
  p_timeframe text, p_period_start date, p_changes jsonb, p_time_zone text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  goal public.goals%rowtype;
  medal public.medal_period_results%rowtype;
  change jsonb;
  goal_id_input uuid;
  local_today date;
  month_start date;
  previous_start date;
  previous_end date;
  log_date date;
  old_value numeric;
  new_value numeric;
  expected numeric;
  changed boolean := false;
  task_count integer;
  done_count integer;
  quality_started_at timestamptz;
  current_total numeric;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if p_timeframe is null or p_timeframe not in ('day', 'week') or p_period_start is null
    or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone)
    or jsonb_typeof(p_changes) is distinct from 'array' then
    raise exception 'invalid recovery period';
  end if;
  if jsonb_array_length(p_changes) not between 1 and 7 then raise exception 'invalid recovery changes'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 30001));
  local_today := (now() at time zone p_time_zone)::date;
  month_start := date_trunc('month', local_today::timestamp)::date;
  previous_end := case p_timeframe when 'day' then local_today - 1
    else date_trunc('week', local_today::timestamp)::date - 1 end;
  previous_start := case p_timeframe when 'day' then previous_end else previous_end - 6 end;
  if previous_start <> p_period_start then raise exception 'recovery_period_closed'; end if;

  goal_id_input := (p_changes->0->>'goalId')::uuid;
  -- Lock medal tracking before the goal, as in the task recovery procedure.
  perform public.finalize_medal_periods(p_time_zone);
  select * into goal from public.goals where id = goal_id_input and user_id = uid
    and timeframe = p_timeframe and not archived and closed_on is null and goal_mode = 'repeat'
    and start_date <= previous_end and (end_date is null or end_date >= previous_start) for update;
  if not found then raise exception 'recovery_goal_unavailable'; end if;
  if (select count(distinct value->>'date') from jsonb_array_elements(p_changes)) <> jsonb_array_length(p_changes) then
    raise exception 'invalid recovery changes';
  end if;

  for change in select value from jsonb_array_elements(p_changes) loop
    log_date := (change->>'date')::date;
    new_value := (change->>'value')::numeric;
    expected := (change->>'expectedValue')::numeric;
    if (change->>'goalId')::uuid is distinct from goal.id or log_date is null
      or log_date not between previous_start and previous_end or log_date < goal.start_date
      or (goal.end_date is not null and log_date > goal.end_date)
      or new_value is null or new_value < 0 or new_value > goal.target or expected is null then
      raise exception 'invalid recovery changes';
    end if;
    if goal.kind = 'goal' and p_timeframe = 'day' and goal.weekday_mask is not null
      and (goal.weekday_mask & (1 << (extract(isodow from log_date)::integer - 1))) = 0 then
      raise exception 'recovery_goal_unavailable';
    end if;
    select coalesce(sum(value), 0) into old_value from public.daily_logs where goal_id = goal.id and date = log_date;
    if old_value <> expected and old_value <> new_value then raise exception 'recovery_conflict'; end if;
    if old_value <> new_value then
      changed := true;
      insert into public.daily_logs(goal_id,date,value) values(goal.id,log_date,new_value)
        on conflict (goal_id,date) do update set value=excluded.value;
    end if;
  end loop;
  if not changed then return public.period_recovery_limits(p_time_zone); end if;

  select coalesce(sum(value), 0) into current_total from public.daily_logs
    where goal_id=goal.id and date between previous_start and previous_end;
  if current_total > goal.target * 1.000000000000005 then raise exception 'invalid recovery changes'; end if;
  if not exists(select 1 from public.period_recoveries where user_id=uid and timeframe=p_timeframe and period_start=previous_start) then
    if (public.period_recovery_limits(p_time_zone)->>p_timeframe)::integer <= 0 then
      raise exception 'recovery_limit_exhausted';
    end if;
    insert into public.period_recoveries(user_id,timeframe,period_start,usage_month)
      values(uid,p_timeframe,previous_start,month_start);
  end if;

  if goal.kind = 'task' then
    select * into medal from public.medal_period_results
      where user_id = uid and timeframe = p_timeframe and period_start = previous_start for update;
    if found then
      -- Include historical task snapshots, using the same rules as finalize_medal_periods.
      select count(*), count(*) filter (where value >= target)
        into task_count, done_count from (
        select g.target, coalesce((select sum(l.value) from public.daily_logs l
          where l.goal_id = g.id and l.date between previous_start and previous_end), 0) as value
        from public.goals g
        where g.user_id = uid and g.kind = 'task' and g.timeframe = p_timeframe
          and g.start_date <= previous_end and (g.end_date is null or g.end_date >= previous_start)
          and not exists (select 1 from public.medal_task_archive later
            where later.task_id = g.id and later.archived_at >= ((previous_end + 1)::timestamp at time zone medal.time_zone))
        union all
        select a.target, coalesce((select sum((entry->>'value')::numeric)
          from jsonb_array_elements(a.logs) entry
          where (entry->>'date')::date between previous_start and previous_end), 0)
        from (select distinct on (task_id) * from public.medal_task_archive
          where user_id = uid and archived_at >= ((previous_end + 1)::timestamp at time zone medal.time_zone)
          order by task_id, archived_at) a
        where a.timeframe = p_timeframe and a.start_date <= previous_end
          and (a.end_date is null or a.end_date >= previous_start)
      ) tasks;
      select quality_threshold_started_at into quality_started_at from public.medal_config where id = true;
      if task_count > 0 then
        update public.medal_period_results set
          completion_percent = round(100.0 * done_count / task_count)::smallint,
          perfect = done_count = task_count,
          completed = case
            when ((previous_end + 1)::timestamp at time zone medal.time_zone) >= quality_started_at
              then done_count * 5 >= task_count * 4 else done_count = task_count end
        where user_id = uid and timeframe = p_timeframe and period_start = previous_start;
      end if;
    end if;
  
  end if;
  return public.period_recovery_limits(p_time_zone);
end;
$$;

create function public.restore_monthly_task(p_task_id uuid, p_period_start date, p_time_zone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.restore_previous_task(p_task_id, 'month', p_period_start, p_time_zone);
  return public.period_recovery_limits(p_time_zone);
end;
$$;

revoke execute on function public.restore_previous_task(uuid,text,date,text) from authenticated;
revoke execute on function public.restore_previous_goal(uuid,text,date,text) from authenticated;
revoke all on function public.period_recovery_limits(text), public.correct_previous_period(text,date,jsonb,text),
  public.restore_monthly_task(uuid,date,text) from public, anon;
grant execute on function public.period_recovery_limits(text), public.correct_previous_period(text,date,jsonb,text),
  public.restore_monthly_task(uuid,date,text) to authenticated;
commit;
