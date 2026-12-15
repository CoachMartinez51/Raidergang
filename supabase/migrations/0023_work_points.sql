-- Stage 24: Work Leaderboard points.
--   Daily check-in (weight + RPE) ............ 1
--   Lift: more than half the sets logged ..... 3
--   Lift: every set logged ................... 5
--   Perfect week (Mon–Sun: all 7 check-ins
--   and every lift that week logged fully) ... +3      → 30 max in a 4-lift week
-- Points count from _work_start() (stage 25: Mon Nov 23, 2026, when the app began). Pros / individual athletes and coaches aren't on the board.
-- Throwing isn't counted. Safe to re-run.

create or replace function public._work_start() returns date language sql immutable as $$ select date '2026-12-14' $$;
create or replace function public._et_today() returns date language sql stable as $$ select (now() at time zone 'America/New_York')::date $$;

-- One row per athlete per day: did he check in, was it a lift day, sets prescribed vs logged, points that day.
create or replace function public._work_days(p_from date, p_to date, p_person uuid default null)
returns table (person_id uuid, day date, checkin boolean, lift_day boolean, prescribed int, logged int, pts int)
language sql stable security definer set search_path = public as $$
  with ath as (
    select p.id from public.people p
    where p.active and not p.is_coach and not coalesce(p.is_individual_pro, false)
      and (p_person is null or p.id = p_person)
  ),
  days as (
    select a.id as person_id, g::date as day
    from ath a cross join generate_series(p_from, least(p_to, public._et_today()), interval '1 day') g
  ),
  asg as (
    select ba.id, ba.person_id, ba.start_date, b.weeks, b.date_moves, ba.block_id
    from public.block_assignments ba join public.lift_blocks b on b.id = ba.block_id
    where ba.active and ba.person_id in (select id from ath)
  ),
  -- every lift date each assignment schedules (moved days included)
  sched as (
    select s.id as asg_id, bd.id as day_id, w.n as week,
           coalesce((select (m->>'moved_to')::date from jsonb_array_elements(s.date_moves) m
                     where (m->>'week')::int = w.n and (m->>'weekday')::int = bd.weekday limit 1),
                    s.start_date + (w.n - 1) * 7 + bd.weekday - 1) as day
    from asg s
    join public.block_days bd on bd.block_id = s.block_id
    cross join lateral generate_series(1, s.weeks) as w(n)
  ),
  -- the newest assignment covering each date wins (same rule as the app)
  cover as (
    select distinct on (d.person_id, d.day) d.person_id, d.day, s.id as asg_id
    from days d join asg s on s.person_id = d.person_id
     and (d.day between s.start_date and s.start_date + s.weeks * 7 - 1
          or exists (select 1 from sched x where x.asg_id = s.id and x.day = d.day))
    order by d.person_id, d.day, s.start_date desc
  ),
  rx as (
    select c.person_id, c.day, e.id as ex_id,
           greatest(coalesce((e.weeks -> (sc.week - 1) ->> 'sets')::int, 0), 0) as sets
    from cover c
    join sched sc on sc.asg_id = c.asg_id and sc.day = c.day
    join public.block_exercises e on e.block_day_id = sc.day_id
  ),
  lifted as (
    select r.person_id, r.day, sum(r.sets)::int as prescribed,
           sum((select count(distinct l.set_number) from public.current_set_logs l
                where l.person_id = r.person_id and l.block_exercise_id = r.ex_id and l.log_date = r.day
                  and l.set_number between 1 and r.sets
                  and (l.done or l.weight is not null or nullif(l.result, '') is not null or l.alt is not null
                       or l.reps_done is not null or l.seconds_done is not null)))::int as logged
    from rx r group by r.person_id, r.day
  )
  select d.person_id, d.day,
         ci.ok as checkin,
         coalesce(lf.prescribed, 0) > 0 as lift_day,
         coalesce(lf.prescribed, 0), least(coalesce(lf.logged, 0), coalesce(lf.prescribed, 0)),
         (case when ci.ok then 1 else 0 end)
         + (case when coalesce(lf.prescribed, 0) = 0 then 0
                 when lf.logged >= lf.prescribed then 5
                 when lf.logged * 2 > lf.prescribed then 3 else 0 end) as pts
  from days d
  cross join lateral (select exists (select 1 from public.current_checkins c
                                     where c.person_id = d.person_id and c.checkin_date = d.day and c.bodyweight is not null) as ok) ci
  left join lifted lf on lf.person_id = d.person_id and lf.day = d.day
$$;
revoke execute on function public._work_days(date, date, uuid) from public, anon, authenticated;

-- Perfect weeks (Mon–Sun) for the same window: all 7 check-ins and every lift day fully logged.
create or replace function public._work_bonus(p_person uuid default null)
returns table (person_id uuid, week_start date, bonus int)
language sql stable security definer set search_path = public as $$
  select w.person_id, date_trunc('week', w.day)::date, 3
  from public._work_days(public._work_start(), public._et_today(), p_person) w
  group by w.person_id, date_trunc('week', w.day)
  having count(*) filter (where w.checkin) = 7
     and bool_and(not w.lift_day or w.logged >= w.prescribed)
$$;
revoke execute on function public._work_bonus(uuid) from public, anon, authenticated;

-- The board everyone sees: place, name, total points.
create or replace function public.work_leaderboard()
returns table (place int, person_id uuid, name text, points int)
language sql stable security definer set search_path = public as $$
  with tot as (
    select d.person_id, sum(d.pts)::int as pts
    from public._work_days(public._work_start(), public._et_today()) d group by d.person_id
  ), bon as (
    select b.person_id, sum(b.bonus)::int as pts from public._work_bonus() b group by b.person_id
  )
  select (rank() over (order by coalesce(t.pts, 0) + coalesce(b.pts, 0) desc))::int,
         p.id, p.first_name || ' ' || p.last_name,
         (coalesce(t.pts, 0) + coalesce(b.pts, 0))::int
  from tot t join public.people p on p.id = t.person_id
  left join bon b on b.person_id = t.person_id
  where public.me() is not null
  order by 1, p.last_name
$$;
revoke execute on function public.work_leaderboard() from public, anon;
grant execute on function public.work_leaderboard() to authenticated;

-- One athlete's days (his own; coaches can ask for anyone): for Today's Work and This Week So Far.
create or replace function public.my_work(p_from date, p_to date, p_person uuid default null)
returns table (day date, checkin boolean, lift_day boolean, prescribed int, logged int, pts int, perfect_week boolean)
language sql stable security definer set search_path = public as $$
  select d.day, d.checkin, d.lift_day, d.prescribed, d.logged, d.pts,
         exists (select 1 from public._work_bonus(d.person_id) b where b.week_start = date_trunc('week', d.day)::date)
  from public._work_days(greatest(p_from, public._work_start()), p_to,
                         case when public.is_coach() and p_person is not null then p_person else public.me() end) d
  where public.me() is not null
  order by d.day
$$;
revoke execute on function public.my_work(date, date, uuid) from public, anon;
grant execute on function public.my_work(date, date, uuid) to authenticated;

notify pgrst, 'reload schema';
select count(*) as athletes_on_board from public.work_leaderboard();
