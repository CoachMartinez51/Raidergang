-- Stage 20: exercise swap requests, announcement "seen by", lift block templates.
-- Safe to re-run.

-- ---------------------------------------------------------------------
-- Swap requests: an athlete taps "Need a swap" on an exercise; coaches see it on Today.
-- ---------------------------------------------------------------------
create table if not exists public.swap_requests (
  id                uuid primary key default gen_random_uuid(),
  person_id         uuid not null references public.people(id) default public.me(),
  block_exercise_id uuid references public.block_exercises(id) on delete set null,
  exercise_name     text not null,
  for_date          date not null default ((now() at time zone 'America/New_York')::date),
  reason            text not null check (reason in ('pain', 'equipment', 'other')),
  note              text check (note is null or length(note) <= 500),
  created_at        timestamptz not null default now(),
  resolved_at       timestamptz,
  resolved_by       uuid references public.people(id),
  coach_reply       text check (coach_reply is null or length(coach_reply) <= 500)
);
create index if not exists swap_requests_open on public.swap_requests (resolved_at, created_at desc);
alter table public.swap_requests enable row level security;

drop policy if exists "own or coach read" on public.swap_requests;
create policy "own or coach read" on public.swap_requests for select to authenticated
  using (person_id = public.me() or public.is_coach());
drop policy if exists "ask for own" on public.swap_requests;
create policy "ask for own" on public.swap_requests for insert to authenticated
  with check (person_id = public.me() and resolved_at is null and coach_reply is null);
drop policy if exists "coaches answer" on public.swap_requests;
create policy "coaches answer" on public.swap_requests for update to authenticated
  using (public.coach_can_edit()) with check (public.coach_can_edit());
grant select, insert, update on public.swap_requests to authenticated;

-- ---------------------------------------------------------------------
-- Announcements: who has seen each one.
-- ---------------------------------------------------------------------
create table if not exists public.announcement_reads (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  person_id       uuid not null references public.people(id),
  read_at         timestamptz not null default now(),
  primary key (announcement_id, person_id)
);
alter table public.announcement_reads enable row level security;
drop policy if exists "own or coach read" on public.announcement_reads;
create policy "own or coach read" on public.announcement_reads for select to authenticated
  using (person_id = public.me() or public.is_coach());
grant select on public.announcement_reads to authenticated;

create or replace function public.mark_announcements_seen(p_ids uuid[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.me() is null then return; end if;
  insert into public.announcement_reads (announcement_id, person_id)
  select a.id, public.me() from public.announcements a where a.id = any(p_ids)
  on conflict do nothing;
end $$;
revoke execute on function public.mark_announcements_seen(uuid[]) from public, anon;
grant execute on function public.mark_announcements_seen(uuid[]) to authenticated;

-- ---------------------------------------------------------------------
-- Lift block templates: a saved copy you start new blocks from (never assigned).
-- ---------------------------------------------------------------------
alter table public.lift_blocks add column if not exists is_template boolean not null default false;

notify pgrst, 'reload schema';
