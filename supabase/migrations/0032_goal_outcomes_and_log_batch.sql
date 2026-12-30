begin;

alter table public.daily_logs add column if not exists failed boolean not null default false;

-- A period can have many contributions. Keep one explicit outcome, independent
-- of their amounts. A later correction (including recovery) reopens the period.
create or replace function public.reconcile_goal_outcome()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  frame text;
  first_day date;
  next_day date;
begin
  if tg_op = 'UPDATE' and old.value = new.value and not new.failed then return new; end if;
  select timeframe into frame from public.goals
    where id = new.goal_id and kind = 'goal' and goal_mode = 'repeat';
  if not found then return new; end if;
  first_day := date_trunc(frame, new.date::timestamp)::date;
  next_day := first_day + case frame when 'month' then interval '1 month'
    when 'week' then interval '1 week' else interval '1 day' end;
  update public.daily_logs set failed = false
    where goal_id = new.goal_id and failed and date >= first_day and date < next_day
      and (date <> new.date or (tg_op = 'UPDATE' and old.value <> new.value));
  return new;
end;
$$;
revoke all on function public.reconcile_goal_outcome() from public, anon, authenticated;
drop trigger if exists reconcile_goal_outcome on public.daily_logs;
create trigger reconcile_goal_outcome after insert or update of value, failed on public.daily_logs
  for each row execute function public.reconcile_goal_outcome();

create or replace function public.apply_offline_logs(p_operation_id uuid, p_changes jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid(); rec jsonb; current_value numeric; desired numeric; expected numeric; gid uuid; g_start date; g_end date;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from public.offline_receipts where operation_id = p_operation_id and user_id = uid) then
    return;
  end if;
  for rec in select value from jsonb_array_elements(coalesce(p_changes, '[]'::jsonb))
    order by value->>'goalId', value->>'date' loop
    gid := (rec->>'goalId')::uuid;
    select start_date, end_date into g_start, g_end from public.goals
      where id = gid and user_id = uid for update;
    if not found then raise exception using message = 'offline_conflict', errcode = 'P0001'; end if;
    if (rec->>'date')::date < g_start or (g_end is not null and (rec->>'date')::date > g_end) then
      raise exception using message = 'offline_conflict', errcode = 'P0001';
    end if;
    if exists (select 1 from public.offline_receipts where operation_id = p_operation_id and user_id = uid) then
      return;
    end if;
    select coalesce((select value from public.daily_logs where goal_id = gid
      and date = (rec->>'date')::date), 0) into current_value;
    desired := (rec->>'value')::numeric;
    expected := (rec->>'expectedValue')::numeric;
    if current_value <> expected and current_value <> desired then
      raise exception using message = 'offline_conflict', errcode = 'P0001';
    end if;
    if coalesce((rec->>'failed')::boolean, false) and not exists (
      select 1 from public.goals where id = gid and kind = 'goal' and goal_mode = 'repeat'
    ) then raise exception 'offline_conflict'; end if;
    insert into public.daily_logs(goal_id, date, value, failed)
      values(gid, (rec->>'date')::date, desired, coalesce((rec->>'failed')::boolean, false))
      on conflict (goal_id, date) do update set value = excluded.value, failed = excluded.failed;
  end loop;
  insert into public.offline_receipts(operation_id, user_id) values(p_operation_id, uid);
end;
$$;

-- Preserve operation order, optimistic checks and individual retry receipts.
create or replace function public.apply_log_batch(p_operations jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  op jsonb;
begin
  if jsonb_typeof(p_operations) is distinct from 'array' or jsonb_array_length(p_operations) not between 1 and 32 then
    raise exception 'invalid log batch';
  end if;
  for op in select value from jsonb_array_elements(p_operations) loop
    perform public.apply_offline_logs((op->>'id')::uuid, op->'changes');
  end loop;
end;
$$;
revoke all on function public.apply_log_batch(jsonb) from public, anon;
grant execute on function public.apply_log_batch(jsonb) to authenticated;
commit;
