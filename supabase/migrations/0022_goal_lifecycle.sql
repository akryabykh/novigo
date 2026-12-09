begin;

alter table public.goals
  add column goal_mode text not null default 'repeat',
  add column closed_on date,
  add column close_reason text,
  add constraint goals_mode_check check (
    goal_mode = 'repeat'
    or (goal_mode = 'cumulative' and kind = 'goal' and weekday_mask is null and end_date is null)
  ),
  add constraint goals_closure_check check (
    (closed_on is null and close_reason is null)
    or (closed_on is not null and close_reason is not null and kind = 'goal'
      and closed_on >= start_date and (end_date is null or closed_on <= end_date)
      and (close_reason = 'stopped' or (close_reason = 'completed' and goal_mode = 'cumulative')))
  );

-- Keep the existing RPC signature for old clients and queued operations.
create or replace function public.save_horizon(
  p_updates jsonb default '[]'::jsonb,
  p_creates jsonb default '[]'::jsonb,
  p_deletes uuid[] default '{}'::uuid[]
)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  rec jsonb;
  goal public.goals%rowtype;
  closing_day date;
  reason text;
  progress numeric;
begin
  if uid is null then raise exception 'not authenticated'; end if;

  for rec in select * from jsonb_array_elements(coalesce(p_updates, '[]'::jsonb)) loop
    if rec ? 'closedOn' then
      closing_day := (rec->>'closedOn')::date;
      reason := rec->>'closeReason';
      select * into goal
      from public.goals where id = (rec->>'id')::uuid and user_id = uid and kind = 'goal'
      for update;
      if not found or closing_day is null or reason is null then
        raise exception 'invalid goal closure';
      end if;
      if goal.closed_on is not null then
        if goal.closed_on = closing_day and goal.close_reason = reason then continue; end if;
        raise exception 'offline_conflict';
      end if;
      if exists (select 1 from public.daily_logs where goal_id = goal.id and date > closing_day and value > 0) then
        raise exception 'offline_conflict';
      end if;
      if reason = 'completed' then
        select coalesce(sum(value), 0) into progress from public.daily_logs
        where goal_id = goal.id and date between goal.start_date and closing_day;
        if progress + goal.target * 0.000000000000005 < goal.target then
          raise exception 'offline_conflict';
        end if;
      end if;
      update public.goals set closed_on = closing_day, close_reason = reason
      where id = goal.id and user_id = uid;
    else
      update public.goals set title = rec->>'title', target = (rec->>'target')::numeric,
        weight = (rec->>'weight')::numeric, end_date = nullif(rec->>'endDate', '')::date,
        tag = case when rec ? 'tag' then nullif(rec->>'tag', '') else tag end,
        weekday_mask = case when rec ? 'weekdayMask' then (rec->>'weekdayMask')::smallint else weekday_mask end,
        unit = case when rec ? 'unit' then nullif(btrim(rec->>'unit'), '') else unit end,
        habit_emoji = case when rec ? 'emoji' then nullif(btrim(rec->>'emoji'), '') else habit_emoji end,
        habit_step = case when rec ? 'step' then (rec->>'step')::numeric else habit_step end
      where id = (rec->>'id')::uuid and user_id = uid and closed_on is null;
      if not found then raise exception 'goal % is closed or missing', rec->>'id'; end if;
    end if;
  end loop;

  if array_length(p_deletes, 1) is not null then
    delete from public.goals where id = any(p_deletes) and user_id = uid and closed_on is null;
  end if;
  insert into public.goals(id, user_id, kind, title, timeframe, target, weight, start_date, end_date,
      tag, weekday_mask, unit, habit_emoji, habit_step, goal_mode)
    select coalesce((c->>'id')::uuid, gen_random_uuid()), uid, c->>'kind', c->>'title', c->>'timeframe',
      (c->>'target')::numeric, (c->>'weight')::numeric, (c->>'startDate')::date,
      nullif(c->>'endDate', '')::date, nullif(c->>'tag', ''), (c->>'weekdayMask')::smallint,
      nullif(btrim(c->>'unit'), ''), nullif(btrim(c->>'emoji'), ''), (c->>'step')::numeric,
      coalesce(c->>'mode', 'repeat')
    from jsonb_array_elements(coalesce(p_creates, '[]'::jsonb)) c;
end;
$$;

-- Serialize a contribution with closure and cumulative writes from other devices.
create or replace function public.enforce_log_in_goal_period()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  goal public.goals%rowtype;
  other_days numeric;
  previous_value numeric;
begin
  select * into goal from public.goals where id = new.goal_id for update;

  if not found then raise exception 'goal % not found', new.goal_id; end if;
  if goal.closed_on is not null then raise exception 'offline_conflict'; end if;
  if new.date < goal.start_date then
    raise exception 'log date % is before goal start %', new.date, goal.start_date;
  end if;
  if goal.end_date is not null and new.date > goal.end_date then
    raise exception 'log date % is after goal end %', new.date, goal.end_date;
  end if;
  if goal.goal_mode = 'cumulative' then
    select coalesce(sum(value) filter (where date <> new.date), 0),
      coalesce(max(value) filter (where date = new.date), 0)
    into other_days, previous_value from public.daily_logs where goal_id = goal.id;
    if new.value > previous_value and other_days + new.value > goal.target * 1.000000000000005 then
      raise exception 'offline_conflict';
    end if;
  end if;
  return new;
end;
$$;

commit;
