-- 0025 · Work points: a check-off item (e.g. Waiter Walk, 2 sets) shows ONE checkbox in the lift screen,
-- so it now counts as 1 set for points too. Fixes lifts stuck at "21 / 22 sets" after everything was done.
-- Recomputes on the fly, so past days are corrected too. Safe to re-run.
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
           -- a check-off item with nothing to enter per set (no AMRAP / ALAP) is one checkbox in the app → counts as 1 set
           case when e.log_type = 'done' and coalesce(e.weeks -> (sc.week - 1) ->> 'reps', '') !~* 'amrap|alap'
                then least(greatest(coalesce((e.weeks -> (sc.week - 1) ->> 'sets')::int, 0), 0), 1)
                else greatest(coalesce((e.weeks -> (sc.week - 1) ->> 'sets')::int, 0), 0) end as sets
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

notify pgrst, 'reload schema';
