begin;

create table public.goal_recoveries (
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_id uuid not null,
  timeframe text not null check (timeframe in ('day', 'week', 'month')),
  period_start date not null,
  usage_month date not null,
  recovered_at timestamptz not null default now(),
  primary key (user_id, goal_id, timeframe, period_start)
);
create index goal_recoveries_month_idx on public.goal_recoveries(user_id, usage_month, timeframe);
alter table public.goal_recoveries enable row level security;
revoke all on public.goal_recoveries from public, anon, authenticated;

create function public.goal_recovery_limits(p_time_zone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  month_start date;
  local_today date;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise exception 'invalid time zone';
  end if;
  local_today := (now() at time zone p_time_zone)::date;
  month_start := date_trunc('month', local_today::timestamp)::date;
  return (
    select jsonb_build_object(
      'monthStart', month_start,
      'day', greatest(0, 3 - count(*) filter (where timeframe = 'day')),
      'week', greatest(0, 2 - count(*) filter (where timeframe = 'week')),
      'month', greatest(0, 1 - count(*) filter (where timeframe = 'month')))
    from public.goal_recoveries where user_id = uid and usage_month = month_start
  );
end;
$$;

create function public.restore_previous_goal(
  p_goal_id uuid, p_timeframe text, p_period_start date, p_time_zone text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  goal public.goals%rowtype;
  local_today date;
  month_start date;
  previous_start date;
  previous_end date;
  log_date date;
  progress numeric;
  log_value numeric;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if p_timeframe not in ('day', 'week', 'month') or p_period_start is null
    or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise exception 'invalid recovery period';
  end if;

  -- Serialize restores per account, including retries from another device.
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 28002));
  local_today := (now() at time zone p_time_zone)::date;
  month_start := date_trunc('month', local_today::timestamp)::date;
  previous_end := case p_timeframe when 'day' then local_today - 1
    when 'week' then date_trunc('week', local_today::timestamp)::date - 1
    else month_start - 1 end;
  previous_start := case p_timeframe when 'day' then previous_end
    when 'week' then previous_end - 6
    else date_trunc('month', previous_end::timestamp)::date end;

  if p_period_start <> previous_start then raise exception 'recovery_period_closed'; end if;
  if exists (select 1 from public.goal_recoveries where user_id = uid and goal_id = p_goal_id
    and timeframe = p_timeframe and period_start = previous_start) then
    return public.goal_recovery_limits(p_time_zone);
  end if;

  select * into goal from public.goals
    where id = p_goal_id and user_id = uid and kind = 'goal' and goal_mode = 'repeat' and timeframe = p_timeframe
      and not archived and closed_on is null and start_date <= previous_end
      and (end_date is null or end_date >= previous_start)
    for update;
  if not found then raise exception 'recovery_goal_unavailable'; end if;
  if p_timeframe = 'day' and goal.weekday_mask is not null and
    (goal.weekday_mask & (1 << (extract(isodow from previous_end)::integer - 1))) = 0 then
    raise exception 'recovery_goal_unavailable';
  end if;

  select coalesce(sum(value), 0) into progress from public.daily_logs
    where goal_id = goal.id and date between previous_start and previous_end;
  if progress >= goal.target then return public.goal_recovery_limits(p_time_zone); end if;
  if (public.goal_recovery_limits(p_time_zone)->>p_timeframe)::integer <= 0 then
    raise exception 'recovery_limit_exhausted';
  end if;

  log_date := least(previous_end, goal.end_date);
  select coalesce(sum(value), 0) into log_value from public.daily_logs where goal_id = goal.id and date = log_date;
  insert into public.goal_recoveries(user_id, goal_id, timeframe, period_start, usage_month)
    values (uid, goal.id, p_timeframe, previous_start, month_start);
  insert into public.daily_logs(goal_id, date, value)
    values (goal.id, log_date, log_value + goal.target - progress)
    on conflict (goal_id, date) do update set value = excluded.value;

  return public.goal_recovery_limits(p_time_zone);
end;
$$;
revoke all on function public.goal_recovery_limits(text) from public, anon;
revoke all on function public.restore_previous_goal(uuid, text, date, text) from public, anon;
grant execute on function public.goal_recovery_limits(text) to authenticated;
grant execute on function public.restore_previous_goal(uuid, text, date, text) to authenticated;
commit;
