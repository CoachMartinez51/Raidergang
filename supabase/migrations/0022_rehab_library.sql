-- Stage 23: a lift's rehab option can point at a Library exercise, so athletes get its video.
-- Safe to re-run.
alter table public.block_exercises add column if not exists rehab_exercise_id uuid references public.exercises(id) on delete set null;

-- Link the rehab options already typed in when the text names a Library exercise exactly
-- (e.g. "Rehab = Floor Press" → Floor Press). Anything else stays as typed.
update public.block_exercises be
set rehab_exercise_id = x.id
from public.exercises x
where be.rehab is not null and be.rehab_exercise_id is null and x.active
  and lower(btrim(regexp_replace(be.rehab, '^\s*rehab\s*=\s*', '', 'i'))) = lower(btrim(x.name));

notify pgrst, 'reload schema';
select count(*) filter (where rehab_exercise_id is not null) as rehab_linked_to_library,
       count(*) filter (where rehab is not null) as rehab_options
from public.block_exercises;
