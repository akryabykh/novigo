begin;

-- Only snapshots still in effect at midnight count towards the closed day.
create or replace function public.set_rest_day(
  p_day date, p_enabled boolean, p_time_zone text, p_requested_at timestamptz,
  p_operation_id uuid
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if p_operation_id is not null and exists (
    select 1 from public.offline_receipts where operation_id = p_operation_id and user_id = uid
  ) then return; end if;
  if p_day is null or p_enabled is null or p_requested_at is null or
      not exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise exception 'invalid rest day request';
  end if;
  -- A queued offline tap may arrive after midnight. Its original local time
  -- determines whether it was made before that day's close.
  if p_requested_at > now() + interval '5 minutes' or
      p_requested_at >= ((p_day + 1)::timestamp at time zone p_time_zone) then
    raise exception 'day_closed';
  end if;
  if exists (select 1 from public.medal_period_results
      where user_id = uid and timeframe = 'day' and period_start = p_day) then
    raise exception 'offline_conflict: day already finalized';
  end if;
  insert into public.medal_zone_observations(user_id, observed_at, time_zone)
    values (uid, p_requested_at, p_time_zone) on conflict do nothing;
  if p_enabled then
    if exists (select 1 from public.goals
        where user_id = uid and kind = 'task' and timeframe = 'day'
          and start_date <= p_day and (end_date is null or end_date >= p_day))
      or exists (select 1 from public.medal_task_archive
        where user_id = uid and timeframe = 'day'
          and start_date <= p_day and (end_date is null or end_date >= p_day)
          and archived_at >= ((p_day + 1)::timestamp at time zone p_time_zone)) then
      raise exception 'offline_conflict: day has tasks';
    end if;
    insert into public.rest_days(user_id, day, time_zone, requested_at)
      values (uid, p_day, p_time_zone, p_requested_at)
      on conflict (user_id, day) do nothing;
  else
    delete from public.rest_days where user_id = uid and day = p_day;
  end if;
  if p_operation_id is not null then
    insert into public.offline_receipts(operation_id, user_id)
      values (p_operation_id, uid) on conflict do nothing;
  end if;
end;
$$;
commit;
