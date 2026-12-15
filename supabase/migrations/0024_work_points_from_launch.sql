-- Stage 25: Work Leaderboard counts from when the app began: Mon Nov 23, 2026
-- (the app went live Sun Nov 22; Winter Block 1 and daily logging started Mon Nov 23).
create or replace function public._work_start() returns date language sql immutable as $$ select date '2026-11-23' $$;
notify pgrst, 'reload schema';
select place, name, points from public.work_leaderboard() order by place limit 10;
