-- Stage 22: band / chain add-ons on a logged set (the weight stays).
-- e.g. "100 + Orange Band", "185 + Weight Releasers (50 lb)". Safe to re-run.
alter table public.set_logs add column if not exists addons text[];
alter table public.set_logs add column if not exists releaser_lb numeric;
do $$ begin
  alter table public.set_logs add constraint set_logs_addons_ok
    check (addons is null or addons <@ array['Orange Band','Red Band','Green Band','Chains','Weight Releasers']::text[]);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.set_logs add constraint set_logs_releaser_ok check (releaser_lb is null or (releaser_lb > 0 and releaser_lb <= 1000));
exception when duplicate_object then null; end $$;

-- the "newest value per set" view picks up the new columns (they go on the end)
create or replace view public.current_set_logs with (security_invoker = true) as
  select distinct on (person_id, block_exercise_id, log_date, set_number) *
  from public.set_logs
  order by person_id, block_exercise_id, log_date, set_number, created_at desc;
grant select on public.current_set_logs to authenticated;

notify pgrst, 'reload schema';
select 'Add-ons ready' as done;
