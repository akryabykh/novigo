begin;

alter table public.goals
  add column priority text check (priority is null or (kind = 'task' and priority in ('high', 'medium', 'low'))),
  add column sort_order integer check (sort_order is null or (kind = 'task' and sort_order >= 0));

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
        priority = case when rec ? 'priority' then rec->>'priority' else priority end,
        sort_order = case when rec ? 'sortOrder' then (rec->>'sortOrder')::integer else sort_order end,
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
      tag, weekday_mask, unit, habit_emoji, habit_step, goal_mode, priority, sort_order)
    select coalesce((c->>'id')::uuid, gen_random_uuid()), uid, c->>'kind', c->>'title', c->>'timeframe',
      (c->>'target')::numeric, (c->>'weight')::numeric, (c->>'startDate')::date,
      nullif(c->>'endDate', '')::date, nullif(c->>'tag', ''), (c->>'weekdayMask')::smallint,
      nullif(btrim(c->>'unit'), ''), nullif(btrim(c->>'emoji'), ''), (c->>'step')::numeric,
      coalesce(c->>'mode', 'repeat'), c->>'priority', (c->>'sortOrder')::integer
    from jsonb_array_elements(coalesce(p_creates, '[]'::jsonb)) c;
end;
$$;

commit;
