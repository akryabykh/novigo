-- Apply once before publishing the habits redesign. Existing habits keep their schedule.
begin;

alter table public.goals
  add column weekday_mask smallint,
  add column unit text;

alter table public.goals
  add constraint goals_weekday_mask_check check (
    weekday_mask is null or (kind = 'goal' and timeframe = 'day' and weekday_mask between 1 and 127)
  ),
  add constraint goals_unit_check check (
    unit is null or (kind = 'goal' and char_length(btrim(unit)) between 1 and 24)
  );

-- Both the direct write and the offline queue already use this RPC.
-- Omitted fields on updates preserve the existing schedule for older clients.
create or replace function public.save_horizon(
  p_updates jsonb default '[]'::jsonb,
  p_creates jsonb default '[]'::jsonb,
  p_deletes uuid[] default '{}'::uuid[]
)а 
returns void language plpgsql as $$
declare uid uuid := auth.uid(); rec jsonb;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  for rec in select * from jsonb_array_elements(coalesce(p_updates, '[]'::jsonb)) loop
    update public.goals set title = rec->>'title', target = (rec->>'target')::numeric,
      weight = (rec->>'weight')::numeric, end_date = nullif(rec->>'endDate', '')::date,
      tag = case when rec ? 'tag' then nullif(rec->>'tag', '') else tag end,
      weekday_mask = case when rec ? 'weekdayMask' then (rec->>'weekdayMask')::smallint else weekday_mask end,
      unit = case when rec ? 'unit' then nullif(btrim(rec->>'unit'), '') else unit end
      where id = (rec->>'id')::uuid and user_id = uid;
    if not found then raise exception 'goal % not found or not owned', rec->>'id'; end if;
  end loop;
  if array_length(p_deletes, 1) is not null then
    delete from public.goals where id = any(p_deletes) and user_id = uid;
  end if;
  insert into public.goals(id, user_id, kind, title, timeframe, target, weight, start_date, end_date, tag, weekday_mask, unit)
    select coalesce((c->>'id')::uuid, gen_random_uuid()), uid, c->>'kind', c->>'title', c->>'timeframe',
      (c->>'target')::numeric, (c->>'weight')::numeric, (c->>'startDate')::date,
      nullif(c->>'endDate', '')::date, nullif(c->>'tag', ''), (c->>'weekdayMask')::smallint,
      nullif(btrim(c->>'unit'), '')
    from jsonb_array_elements(coalesce(p_creates, '[]'::jsonb)) c;
end;
$$;

commit;
