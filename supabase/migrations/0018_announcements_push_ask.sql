-- Stage 19: daily announcements from coaches + "ask again" for the 11 AM reminder.
-- Safe to re-run.

-- ---------------------------------------------------------------------
-- Announcements: a short note from a coach that every athlete sees at the top of Today.
-- ---------------------------------------------------------------------
create table if not exists public.announcements (
  id          uuid primary key default gen_random_uuid(),
  body        text not null check (length(btrim(body)) between 1 and 500),
  starts_on   date not null default ((now() at time zone 'America/New_York')::date),
  ends_on     date not null default ((now() at time zone 'America/New_York')::date),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.people(id) default public.me(),
  check (ends_on >= starts_on)
);
create index if not exists announcements_dates on public.announcements (ends_on desc, starts_on);
alter table public.announcements enable row level security;

drop policy if exists "signed-in read" on public.announcements;
create policy "signed-in read" on public.announcements for select to authenticated
  using (public.me() is not null and (active or public.is_coach()));
drop policy if exists "editors write" on public.announcements;
create policy "editors write" on public.announcements for all to authenticated
  using (public.coach_can_edit()) with check (public.coach_can_edit());
grant select, insert, update on public.announcements to authenticated;

-- ---------------------------------------------------------------------
-- 11 AM reminder: let a coach put the "turn on reminders" card back on an athlete's Today.
-- ---------------------------------------------------------------------
alter table public.people add column if not exists push_ask_again_at timestamptz;

create or replace function public.push_ask_again(p_person uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.coach_can_edit() then raise exception 'Only coaches who can edit can do this.'; end if;
  update public.people set push_ask_again_at = now() where id = p_person;
end $$;
revoke execute on function public.push_ask_again(uuid) from public, anon;
grant execute on function public.push_ask_again(uuid) to authenticated;

-- Who has the reminder on (any phone saved), for the coach's roster card.
create or replace function public.push_people()
returns setof uuid language sql stable security definer set search_path = public as $$
  select distinct s.person_id from public.push_subscriptions s where public.is_coach()
$$;
revoke execute on function public.push_people() from public, anon;
grant execute on function public.push_people() to authenticated;

-- Does THIS signed-in person have a phone saved? (lets the app re-save a phone the server dropped)
create or replace function public.push_mine()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.push_subscriptions where person_id = public.me())
$$;
revoke execute on function public.push_mine() from public, anon;
grant execute on function public.push_mine() to authenticated;

notify pgrst, 'reload schema';
