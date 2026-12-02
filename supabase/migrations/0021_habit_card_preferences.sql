-- This migration also adds the schedule columns when 0020 has not been applied.
begin;

alter table public.goals
  add column if not exists weekday_mask smallint,
  add column if not exists unit text,
  add column if not exists habit_emoji text,
  add column if not exists habit_step numeric;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.goals'::regclass and conname = 'goals_weekday_mask_check') then
    alter table public.goals add constraint goals_weekday_mask_check check (
      weekday_mask is null or (kind = 'goal' and timeframe = 'day' and weekday_mask between 1 and 127)
    );
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.goals'::regclass and conname = 'goals_unit_check') then
    alter table public.goals add constraint goals_unit_check check (
      unit is null or (kind = 'goal' and char_length(btrim(unit)) between 1 and 24)
    );
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.goals'::regclass and conname = 'goals_habit_display_check') then
    alter table public.goals add constraint goals_habit_display_check check (
      (habit_emoji is null or (kind = 'goal' and char_length(btrim(habit_emoji)) between 1 and 16))
      and (habit_step is null or (kind = 'goal' and habit_step > 0 and habit_step < 'Infinity'::numeric))
    );
  end if;
end;
$$;

-- Older clients omit the new fields. Offline writes still share this RPC.
create or replace function public.save_horizon(
  p_updates jsonb default '[]'::jsonb,
  p_creates jsonb default '[]'::jsonb,
  p_deletes uuid[] default '{}'::uuid[]
)
returns void language plpgsql as $$
declare uid uuid := auth.uid(); rec jsonb;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  for rec in select * from jsonb_array_elements(coalesce(p_updates, '[]'::jsonb)) loop
    update public.goals set title = rec->>'title', target = (rec->>'target')::numeric,
      weight = (rec->>'weight')::numeric, end_date = nullif(rec->>'endDate', '')::date,
      tag = case when rec ? 'tag' then nullif(rec->>'tag', '') else tag end,
      weekday_mask = case when rec ? 'weekdayMask' then (rec->>'weekdayMask')::smallint else weekday_mask end,
      unit = case when rec ? 'unit' then nullif(btrim(rec->>'unit'), '') else unit end,
      habit_emoji = case when rec ? 'emoji' then nullif(btrim(rec->>'emoji'), '') else habit_emoji end,
      habit_step = case when rec ? 'step' then (rec->>'step')::numeric else habit_step end
      where id = (rec->>'id')::uuid and user_id = uid;
    if not found then raise exception 'goal % not found or not owned', rec->>'id'; end if;
  end loop;
  if array_length(p_deletes, 1) is not null then
    delete from public.goals where id = any(p_deletes) and user_id = uid;
  end if;
  insert into public.goals(id, user_id, kind, title, timeframe, target, weight, start_date, end_date, tag, weekday_mask, unit, habit_emoji, habit_step)
    select coalesce((c->>'id')::uuid, gen_random_uuid()), uid, c->>'kind', c->>'title', c->>'timeframe',
      (c->>'target')::numeric, (c->>'weight')::numeric, (c->>'startDate')::date,
      nullif(c->>'endDate', '')::date, nullif(c->>'tag', ''), (c->>'weekdayMask')::smallint,
      nullif(btrim(c->>'unit'), ''), nullif(btrim(c->>'emoji'), ''), (c->>'step')::numeric
    from jsonb_array_elements(coalesce(p_creates, '[]'::jsonb)) c;
end;
$$;

commit;
