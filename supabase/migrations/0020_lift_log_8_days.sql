-- =====================================================================
-- The Raidergang — athletes can log or fix lifts from the last 8 days
-- (was 7), so last Monday's lift can still be filled in on Tuesday.
-- =====================================================================
drop policy if exists "log own sets" on public.set_logs;
create policy "log own sets" on public.set_logs for insert to authenticated
  with check (
    person_id = public.me()
    and log_date between (now() at time zone 'America/New_York')::date - 8
                     and (now() at time zone 'America/New_York')::date + 1
  );
select 'Athletes can now log the last 8 days' as done;
