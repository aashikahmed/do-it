-- Keep going: a pact that's ending (from three days before its last day) or has ended carries on as a new stretch, a
-- pact of its own linked by previous_id, with a length and rules of its choosing. Good days add up across stretches in
-- the app; nothing here counts them. Everything is additive: start_next_round() and start_next_level() stay as they
-- are for the code that's live while this deploys, and take the same row lock, so they can't cross with keep_going().

-- ───────────────────────── days never fall in two stretches ─────────────────────────
-- A stretch starts after the one before it ends. keep_going() sees to that when it makes one, this keeps it true when
-- either of them is edited. Every start_next_round() so far started after the end, so nothing that's live trips it.
create function public.pacts_no_overlap() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from pacts b where b.id = new.previous_id and new.start_date <= b.start_date + b.duration_days - 1) then
    raise exception 'The days before this aren''t over by then';
  end if;
  if exists (select 1 from pacts n where n.previous_id = new.id and n.start_date <= new.start_date + new.duration_days - 1) then
    raise exception 'More days were already added after this one';
  end if;
  return new;
end $$;
revoke execute on function public.pacts_no_overlap() from public, anon, authenticated;
create trigger pacts_no_overlap before insert or update of start_date, duration_days on public.pacts
  for each row execute function public.pacts_no_overlap();

-- Deleting a stretch in the middle takes its own days away and nothing else: the one after it follows the one before.
-- The name matters: it has to run before the foreign key's "on delete set null" (RI_…), which would lose the link.
-- After the delete, so previous_id stays unique. One at a time: deleting several neighbours in one statement would
-- lose the link to the one before them. Nothing in the app does that.
create function public.pacts_relink() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update pacts set previous_id = (select id from pacts where id = old.previous_id) where previous_id = old.id;
  return null;
end $$;
revoke execute on function public.pacts_relink() from public, anon, authenticated;
create trigger "A_pacts_relink" after delete on public.pacts
  for each row when (old.previous_id is not null) execute function public.pacts_relink();

-- ───────────────────────── keep going ─────────────────────────
-- Returns { id, created }. The app works out the rules (the same ones, changed ones, or the idea's next level), and
-- update_pact() cleans them up and checks them, so there's one set of rules about rules.
-- p_title: null keeps the name. p_level: the idea's level, when it's a step up.
create function public.keep_going(
  p_prev uuid, p_title text, p_cadence text, p_times_per_week int, p_duration_days int,
  p_measure text, p_direction text, p_unit text, p_target numeric,
  p_rest_days int, p_limit_step numeric, p_ask_next_morning boolean, p_level text
) returns json
language plpgsql security definer set search_path = public as $$
declare p pacts; n pacts; today date; last_day date; starts date; nid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  -- taps at the same moment wait for each other here, and the second one finds the first one's stretch
  select * into p from pacts where id = p_prev for update;
  if p.id is null or not public.is_member(p_prev) then raise exception 'Pact not found'; end if;
  select * into n from pacts where previous_id = p_prev;
  if n.id is not null then
    if not public.is_member(n.id) then raise exception 'You left this pact, so you can''t rejoin it'; end if;
    return json_build_object('id', n.id, 'created', false);
  end if;

  today := (now() at time zone p.timezone)::date;
  last_day := p.start_date + p.duration_days - 1;
  -- KEEP_GOING_DAYS in lib/keep-going.ts
  if today < last_day - 3 then raise exception 'You can add more days from three days before the end'; end if;
  starts := greatest(today, last_day + 1);

  insert into pacts (title, emoji, color, cadence, times_per_week, duration_days, start_date, timezone,
                     measure, direction, unit, target, freezes_allowed, created_by, previous_id, round,
                     kind, subject, rest_days, limit_step, ask_next_morning, craving_plan, idea_id, idea_level)
  values (coalesce(nullif(trim(p_title), ''), p.title), p.emoji, p.color, p.cadence, p.times_per_week, p.duration_days, starts, p.timezone,
          p.measure, p.direction, p.unit, p.target, p.freezes_allowed, auth.uid(), p.id, p.round + 1,
          p.kind, p.subject, p.rest_days, p.limit_step, p.ask_next_morning, p.craving_plan, p.idea_id, p.idea_level)
  returning id into nid;

  -- Everyone still in it comes along; anyone can leave from the menu. A millisecond apart and never after the pact
  -- itself (that's how the app tells who came along from who joined), so they keep their order and lane colours.
  insert into pact_members (pact_id, user_id, joined_on, joined_at, target)
    select nid, user_id, starts, now() - interval '1 millisecond' * row_number() over (order by joined_at desc, user_id desc), target
    from pact_members where pact_id = p.id and left_on is null;

  perform public.update_pact(nid, p_cadence, p_times_per_week, p_duration_days, starts,
    p_measure, p_direction, p_unit, p_target, p_rest_days, p_limit_step, p_ask_next_morning);
  -- new rules for a new stretch aren't an edit: the push says what they are
  update pacts set edits = '[]'::jsonb, idea_level = coalesce(p_level, idea_level) where id = nid;
  -- a level up, same as start_next_level(): anyone whose own number the new level has passed goes up with it
  if p_level is not null and p.kind = 'build' and p_target is not null then
    update pact_members m set target = null from pacts x
      where x.id = nid and m.pact_id = nid and m.target is not null
        and (m.target = 0 or (x.direction = 'up' and m.target < p_target) or (x.direction = 'down' and m.target > p_target));
  end if;
  return json_build_object('id', nid, 'created', true);
end $$;
revoke execute on function public.keep_going(uuid, text, text, int, int, text, text, text, numeric, int, numeric, boolean, text) from public, anon;
grant execute on function public.keep_going(uuid, text, text, int, int, text, text, text, numeric, int, numeric, boolean, text) to authenticated;

-- ───────────────────────── joining and leaving while more days are already added ─────────────────────────
-- Someone who joins in the last days of a stretch is in the next one too, if it's been added already.
create function public.join_next_stretch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into pact_members (pact_id, user_id, joined_on)
    select n.id, new.user_id, n.start_date from pacts n
    where n.previous_id = new.pact_id and n.start_date > (now() at time zone n.timezone)::date
      and (select count(*) from pact_members m where m.pact_id = n.id and m.left_on is null) < 10
    on conflict do nothing;
  return null;
end $$;
revoke execute on function public.join_next_stretch() from public, anon, authenticated;
create trigger pact_members_join_next after insert on public.pact_members
  for each row when (new.left_on is null) execute function public.join_next_stretch();

-- Same as before, plus: the row lock the others take, so leaving and keeping going can't cross, and leaving also takes
-- you out of days that were added but haven't started. You were never in those, so the row goes (and you can join them
-- later with a link). If you added them, whoever has been in it longest looks after them, or they go if it was only you.
create or replace function public.leave_pact(p_pact uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p pacts; n pacts; today date; heir uuid;
begin
  select * into p from pacts where id = p_pact for update;
  if p.id is null or not public.is_member(p_pact) then raise exception 'Pact not found'; end if;
  today := (now() at time zone p.timezone)::date;
  update pact_members set left_on = today where pact_id = p_pact and user_id = auth.uid();

  select * into n from pacts where previous_id = p_pact and start_date > today for update;
  if n.id is null or not public.is_member(n.id) then return; end if;
  delete from pact_members where pact_id = n.id and user_id = auth.uid();
  if n.created_by = auth.uid() then
    select user_id into heir from pact_members where pact_id = n.id and left_on is null order by joined_at, user_id limit 1;
    if heir is null then delete from pacts where id = n.id;
    else update pacts set created_by = heir where id = n.id;
    end if;
  end if;
end $$;

-- Same as 20261127000000_explore.sql, plus: a number set while more days are already added goes along to them, as it does
-- when they're added after. That includes someone who joins in the last days: join_next_stretch() has put them in both by
-- the time they pick one. Only where the same thing is counted, and not if those days are a level up that passes it.
create or replace function public.set_my_number(p_pact uuid, p_target numeric) returns void
language plpgsql security definer set search_path = public as $$
declare p pacts;
begin
  -- the row lock the check-in guard takes, so a number and a first check-in can't cross
  select * into p from pacts where id = p_pact for update;
  if auth.uid() is null or p.id is null or not public.is_member(p_pact) then raise exception 'Pact not found'; end if;
  if p.kind <> 'build' or p.measure = 'none' then raise exception 'This pact has no number to set'; end if;
  if (now() at time zone p.timezone)::date > p.start_date + p.duration_days - 1 then raise exception 'This pact has already finished'; end if;
  if exists (select 1 from checkins where pact_id = p_pact and user_id = auth.uid())
     or exists (select 1 from day_changes where pact_id = p_pact and user_id = auth.uid()) then
    raise exception 'You''ve checked in, so your number stays for this round';
  end if;
  update pact_members set target = p_target where pact_id = p_pact and user_id = auth.uid() and left_on is null;
  update pact_members m
    set target = case when n.idea_level is distinct from p.idea_level and n.target is not null
                       and (p_target = 0 or (n.direction = 'up' and p_target < n.target) or (n.direction = 'down' and p_target > n.target))
                      then null else p_target end
    from pacts n
    where n.previous_id = p_pact and n.start_date > (now() at time zone n.timezone)::date
      and n.measure = p.measure and n.unit is not distinct from p.unit and n.direction = p.direction
      and m.pact_id = n.id and m.user_id = auth.uid() and m.left_on is null;
end $$;

-- ───────────────────────── what came before ─────────────────────────
-- Everything lib/rounds.ts needs to add up earlier stretches, in one call that runs next to the page's other queries:
--   before: each stretch before the given pacts, with who was in it and what they logged
--   next:   the stretch after each of them
-- For one person's pacts (p_user), some pacts (p_pacts), or both. With p_user alone, `before` leaves out the stretches
-- they're in: home loads all of those anyway. `mine` is whether p_user is in that stretch now, which is what row level
-- security lets them open.
-- It reads stretches the person wasn't in, because the total between everyone and a partner's number include them. So
-- it's for the server only (service role): the app turns those into totals and never sends their days to anyone.
create function public.earlier_stretches(p_user uuid, p_pacts uuid[]) returns jsonb
language sql stable security definer set search_path = public as $$
  with recursive heads as (
    select p.id, p.previous_id from pacts p
    where (p_user is not null or p_pacts is not null)
      and (p_pacts is null or p.id = any (p_pacts))
      and (p_user is null or exists (select 1 from pact_members m where m.pact_id = p.id and m.user_id = p_user and m.left_on is null))
  ), chain as (
    select previous_id as id from heads where previous_id is not null
    union
    select p.previous_id from chain c join pacts p on p.id = c.id where p.previous_id is not null
  )
  select jsonb_build_object(
    'before', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'previous_id', p.previous_id, 'start_date', p.start_date, 'duration_days', p.duration_days,
        'cadence', p.cadence, 'times_per_week', p.times_per_week, 'kind', p.kind, 'target', p.target,
        'limit_step', p.limit_step, 'rest_days', p.rest_days, 'measure', p.measure, 'direction', p.direction, 'unit', p.unit,
        'mine', exists (select 1 from pact_members m where m.pact_id = p.id and m.user_id = p_user and m.left_on is null),
        'members', coalesce((select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'joined_on', m.joined_on, 'left_on', m.left_on, 'joined_day', (m.joined_at at time zone p.timezone)::date))
                             from pact_members m where m.pact_id = p.id), '[]'::jsonb),
        'checkins', coalesce((select jsonb_agg(jsonb_build_object('user_id', c.user_id, 'day', c.day, 'value', c.value))
                              from checkins c where c.pact_id = p.id), '[]'::jsonb),
        'misses', coalesce((select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'day', x.day))
                            from misses x where x.pact_id = p.id), '[]'::jsonb)))
      from pacts p where p.id in (select id from chain)
        and not (p_pacts is null and exists (select 1 from pact_members m where m.pact_id = p.id and m.user_id = p_user and m.left_on is null))), '[]'::jsonb),
    'next', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id, 'previous_id', n.previous_id, 'start_date', n.start_date, 'duration_days', n.duration_days,
        'mine', exists (select 1 from pact_members m where m.pact_id = n.id and m.user_id = p_user and m.left_on is null)))
      from pacts n where n.previous_id in (select id from heads)), '[]'::jsonb))
$$;
revoke execute on function public.earlier_stretches(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.earlier_stretches(uuid, uuid[]) to service_role;
