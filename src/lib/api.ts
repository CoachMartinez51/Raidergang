import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { NewThrowLog, ThrowAssignment, ThrowDay, ThrowDayDraft, ThrowLog, ThrowProgram } from './throwing';
import type { Announcement, SwapRequest, WorkDay, WorkRank, Category, Checkin, GoodsItem, GoodsSection, Drill, DrillDraft, Exercise, ExerciseDraft, Goal, GoalKind, Group, LibrarySync, Membership, NewGoodsItem, Person, PersonDraft, Video, VideoPatch } from './types';
import { demoApi } from './demo';
import { addDays, isoDay } from './dates';
import type { SprintResult, SprintSession, SprintType, SpotlightRow } from './sprints';
import type { BlockDayPatch, BlockExercisePatch, NewBlockExercise } from './lifts';
import type { Assignment, BlockDay, LiftBlock, LiftPrep, PrepItem, RehabSwitch, SetLog } from './lifts';

export interface Api {
  mode: 'live' | 'demo';
  /** Signed-in Google email, or null if signed out */
  sessionEmail(): Promise<string | null>;
  onAuthChange(cb: () => void): () => void;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  /** Links the Google account to the roster. Null = not invited. */
  me(): Promise<Person | null>;

  listPeople(): Promise<Person[]>;
  addPerson(p: PersonDraft): Promise<Person>;
  updatePerson(id: string, patch: Partial<PersonDraft>): Promise<Person>;

  listGroups(): Promise<Group[]>;
  listMemberships(): Promise<Membership[]>;
  createGroup(name: string): Promise<Group>;
  setGroups(personId: string, groupIds: string[]): Promise<void>;

  currentGoals(personId: string): Promise<Partial<Record<GoalKind, Goal>>>;
  addGoal(personId: string, kind: GoalKind, body: string): Promise<void>;

  checkinFor(personId: string, day: string): Promise<Checkin | null>;
  saveCheckin(c: Pick<Checkin, 'person_id' | 'checkin_date' | 'bodyweight' | 'readiness' | 'note'>): Promise<Checkin>;
  checkinsOn(day: string): Promise<Checkin[]>;
  checkinHistory(personId: string, days: number): Promise<Checkin[]>;
  /** Everyone's check-ins between two dates (coaches). */
  checkinsBetween(from: string, to: string): Promise<Checkin[]>;

  currentGoods(personId: string): Promise<GoodsItem[]>;

  listBlocks(): Promise<LiftBlock[]>;
  savePrep(block: LiftBlock, day: BlockDay, items: PrepItem[]): Promise<LiftPrep>;
  /** Coach block editing */
  updateBlockDay(id: string, patch: BlockDayPatch): Promise<void>;
  /** Add a lift day to a block (weekday 1 = Monday). */
  addBlockDay(blockId: string, weekday: number, label: string, focus: BlockDay['focus']): Promise<void>;
  updateBlockExercise(id: string, patch: BlockExercisePatch): Promise<void>;
  addBlockExercise(row: NewBlockExercise): Promise<void>;
  /** Refuses if athletes already logged sets on it (those logs would be lost). */
  removeBlockExercise(id: string): Promise<void>;
  assignmentsFor(personId: string | null): Promise<Assignment[]>;
  assignBlock(blockId: string, personIds: string[], startDate: string): Promise<number>;
  endAssignment(id: string): Promise<void>;
  /** Rename, or archive (hide from the coach's list) / restore a block. Archiving also ends everyone's start on it. */
  updateBlock(id: string, patch: { name?: string; archived?: boolean }): Promise<void>;
  /** Delete a block for good. Refused once any athlete has logged a set on it (archive it instead). */
  deleteBlock(id: string): Promise<void>;
  /** Copy a whole lift block (days + exercises) under a new name. Returns the new block id. */
  copyBlock(blockId: string, name: string, opts?: { template?: boolean }): Promise<string>;
  /** A new empty block (add lift days on the board). Returns its id. */
  createBlock(name: string, weeks: number, opts?: { template?: boolean }): Promise<string>;
  /** Swap requests: open ones (coaches), or one athlete's. */
  swapRequests(opts: { open?: boolean; personId?: string }): Promise<SwapRequest[]>;
  askSwap(r: { block_exercise_id: string | null; exercise_name: string; for_date: string; reason: SwapRequest['reason']; note: string | null }): Promise<void>;
  resolveSwap(id: string, reply: string | null): Promise<void>;
  /** Announcement "seen by" */
  markAnnouncementsSeen(ids: string[]): Promise<void>;
  announcementReads(ids: string[]): Promise<{ announcement_id: string; person_id: string }[]>;
  rehabSwitches(personId: string | null): Promise<RehabSwitch[]>;
  setRehab(personId: string, blockExerciseId: string, on: boolean): Promise<void>;
  setLogs(opts: { personId?: string; from: string; to: string; blockExerciseIds?: string[] }): Promise<SetLog[]>;
  logSet(row: Omit<SetLog, 'id' | 'created_at'>): Promise<SetLog>;

  listCategories(): Promise<Category[]>;
  listExercises(): Promise<Exercise[]>;
  saveExercise(id: string | null, e: ExerciseDraft): Promise<Exercise>;
  listDrills(): Promise<Drill[]>;
  saveDrill(id: string | null, d: DrillDraft): Promise<Drill>;
  lastLibrarySync(): Promise<LibrarySync | null>;
  /** Add Library items to players' Goods (coaches). */
  prescribeGoods(rows: NewGoodsItem[]): Promise<number>;
  /** Take items off players' Goods. History is kept (rows are retired, not deleted). Returns the ids removed. */
  removeGoods(ids: string[]): Promise<string[]>;
  /** Clear every current Goods item (optionally only some sections) for these players. Returns the ids removed. */
  clearGoods(personIds: string[], sections: GoodsSection[] | null): Promise<string[]>;
  /** Throwing programs */
  throwPrograms(): Promise<ThrowProgram[]>;
  throwDays(programId: string, from: string, to: string): Promise<ThrowDay[]>;
  saveThrowDay(programId: string, day: string, d: ThrowDayDraft): Promise<ThrowDay>;
  copyThrowProgram(fromId: string, name: string): Promise<string>;
  throwAssignments(): Promise<ThrowAssignment[]>;
  setThrowProgram(personId: string, programId: string | null): Promise<void>;
  setThrowVelo(personId: string, mph: number | null): Promise<void>;
  /** Throw check-offs (latest per person per day). personId null = everyone (coaches). */
  throwLogs(opts: { personId: string | null; from: string; to: string }): Promise<ThrowLog[]>;
  logThrow(row: NewThrowLog): Promise<ThrowLog>;
  /** The athlete's current program and its days in a date range. */
  myThrowing(personId: string, from: string, to: string): Promise<{ program: ThrowProgram | null; days: ThrowDay[] }>;
  /** 11 AM reminder */
  pushPublicKey(): Promise<string | null>;
  savePushSubscription(endpoint: string, p256dh: string, auth: string, userAgent: string): Promise<void>;
  sendTestPush(): Promise<void>;
  pushStatus(): Promise<{ athletes: number; with_reminders: number } | null>;
  /** Ids of athletes with the reminder on (coaches). */
  pushPeople(): Promise<string[]>;
  /** Does the signed-in person have a phone saved for reminders? */
  pushMine(): Promise<boolean>;
  /** Put the "turn on reminders" card back on an athlete's Today. */
  pushAskAgain(personId: string): Promise<void>;
  /** Announcements showing on `day` (athletes), or everything from the last 2 weeks on (coaches: day = null). */
  announcements(day: string | null): Promise<Announcement[]>;
  postAnnouncement(body: string, startsOn: string, endsOn: string): Promise<void>;
  /** Work Leaderboard: everyone's total points (null = not set up yet). */
  workLeaderboard(): Promise<WorkRank[] | null>;
  /** One athlete's work points per day (his own, or anyone for a coach). null = not set up yet. */
  myWork(from: string, to: string, personId?: string): Promise<WorkDay[] | null>;
  /** Save a new order for Goods items (first id = top). */
  reorderGoods(ids: string[]): Promise<void>;
  removeAnnouncement(id: string): Promise<void>;
  /** Undo a remove / clear. */
  restoreGoods(ids: string[]): Promise<number>;

  /** personId = one athlete; null = everything a coach can see */
  listVideos(personId: string | null): Promise<Video[]>;
  updateVideo(id: string, patch: VideoPatch): Promise<void>;
  rematchVideos(): Promise<number>;

  /** Raw times (not removed). personId null = everyone a coach can see. */
  sprintResults(personId: string | null): Promise<SprintResult[]>;
  logSprint(r: { person_id: string; sprint: SprintType; run_date: string; seconds: number; source?: 'app' | 'coach' }): Promise<SprintResult>;
  removeSprint(id: string): Promise<void>;
  /** Best per testing week with medals: one athlete, or the whole team for coaches. */
  sprintHistory(personId: string): Promise<SprintSession[]>;
  sprintBoard(): Promise<SprintSession[]>;
  /** The Medalists + Most Improved for the latest testing week (whole team can see). */
  sprintSpotlight(): Promise<SpotlightRow[]>;
}

const cleanName = (msg: string) => /duplicate|unique/i.test(msg) ? 'Something with that name is already in the library.' : msg;

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

function liveApi(sb: SupabaseClient): Api {
  return {
    mode: 'live',
    async sessionEmail() {
      const { data } = await sb.auth.getSession();
      return data.session?.user.email ?? null;
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange(() => cb());
      return () => data.subscription.unsubscribe();
    },
    async signIn() {
      await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin, queryParams: { prompt: 'select_account' } },
      });
    },
    async signOut() { await sb.auth.signOut(); },
    async me() {
      const id = must(await sb.rpc('claim_profile')) as string | null;
      if (!id) return null;
      return must(await sb.from('people').select('*').eq('id', id).single()) as Person;
    },

    async listPeople() {
      return must(await sb.from('people').select('*').order('last_name').order('first_name')) as Person[];
    },
    async addPerson(p) {
      return must(await sb.from('people').insert({ ...p, email: p.email.trim().toLowerCase() }).select().single()) as Person;
    },
    async updatePerson(id, patch) {
      const body = patch.email ? { ...patch, email: patch.email.trim().toLowerCase() } : patch;
      const rows = must(await sb.from('people').update(body).eq('id', id).select()) as Person[];
      if (!rows.length) throw new Error('You do not have permission to make that change.');
      return rows[0];
    },

    async listGroups() { return must(await sb.from('groups').select('id,name').order('name')) as Group[]; },
    async listMemberships() { return must(await sb.from('group_members').select('group_id,person_id')) as Membership[]; },
    async createGroup(name) { return must(await sb.from('groups').insert({ name }).select('id,name').single()) as Group; },
    async setGroups(personId, groupIds) {
      const current = (must(await sb.from('group_members').select('group_id').eq('person_id', personId)) as { group_id: string }[]).map(r => r.group_id);
      const add = groupIds.filter(g => !current.includes(g));
      const remove = current.filter(g => !groupIds.includes(g));
      if (add.length) must(await sb.from('group_members').insert(add.map(group_id => ({ group_id, person_id: personId }))));
      if (remove.length) must(await sb.from('group_members').delete().eq('person_id', personId).in('group_id', remove));
    },

    async currentGoals(personId) {
      const rows = must(await sb.from('current_goals').select('*').eq('person_id', personId)) as Goal[];
      return Object.fromEntries(rows.map(g => [g.kind, g]));
    },
    async addGoal(personId, kind, body) {
      must(await sb.from('goals').insert({ person_id: personId, kind, body }));
    },

    async checkinFor(personId, day) {
      const rows = must(await sb.from('current_checkins').select('*').eq('person_id', personId).eq('checkin_date', day)) as Checkin[];
      return rows[0] ?? null;
    },
    async saveCheckin(c) {
      return must(await sb.from('checkins').insert(c).select().single()) as Checkin;
    },
    async checkinsOn(day) {
      return must(await sb.from('current_checkins').select('*').eq('checkin_date', day)) as Checkin[];
    },
    async checkinsBetween(from, to) {
      // the server hands back at most 1000 rows at a time, so page through
      const out: Checkin[] = [];
      for (let off = 0; ; off += 1000) {
        const page = must(await sb.from('current_checkins').select('*').gte('checkin_date', from).lte('checkin_date', to)
          .order('checkin_date').order('person_id').range(off, off + 999)) as Checkin[];
        out.push(...page);
        if (page.length < 1000) return out;
      }
    },
    async checkinHistory(personId, days) {
      const since = addDays(isoDay(), -days);
      return must(await sb.from('current_checkins').select('*').eq('person_id', personId)
        .gte('checkin_date', since).order('checkin_date', { ascending: false })) as Checkin[];
    },

    async currentGoods(personId) {
      return must(await sb.from('current_goods').select('*').eq('person_id', personId).order('sort_order')) as GoodsItem[];
    },

    async listBlocks() {
      // the rehab link needs stage 23; until it's run, load without it
      let res = await sb.from('lift_blocks')
        .select('*, days:block_days(*, prep:lift_preps(*), exercises:block_exercises(*, exercise:exercises!block_exercises_exercise_id_fkey(name, video_url), rehab_exercise:exercises!block_exercises_rehab_exercise_id_fkey(name, video_url)))')
        .order('name');
      hasRehabLink = !res.error;
      if (res.error) res = await sb.from('lift_blocks')
        .select('*, days:block_days(*, prep:lift_preps(*), exercises:block_exercises(*, exercise:exercises(name, video_url)))')
        .order('name');
      const rows = must(res) as LiftBlock[];
      for (const b of rows) {
        b.days.sort((a, c) => a.weekday - c.weekday);
        for (const d of b.days) d.exercises.sort((a, c) => a.sort_order - c.sort_order);
      }
      // Lifting Prep items: use the Library's current video link
      const ids = [...new Set(rows.flatMap(b => b.days.flatMap(d => (d.prep?.items ?? []).map(i => i.exercise_id).filter(Boolean))))] as string[];
      if (ids.length) {
        const vids = must(await sb.from('exercises').select('id, video_url').in('id', ids)) as { id: string; video_url: string | null }[];
        const m = new Map(vids.map(v => [v.id, v.video_url]));
        for (const b of rows) for (const d of b.days) for (const i of d.prep?.items ?? []) if (i.exercise_id && m.get(i.exercise_id)) i.video_url = m.get(i.exercise_id)!;
      }
      return rows;
    },
    async savePrep(block, day, items) {
      if (day.prep_id) {
        return must(await sb.from('lift_preps').update({ items }).eq('id', day.prep_id).select().single()) as LiftPrep;
      }
      const name = `${block.name} · ${['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][day.weekday]} Lifting Prep`;
      const prep = must(await sb.from('lift_preps').insert({ name, items }).select().single()) as LiftPrep;
      must(await sb.from('block_days').update({ prep_id: prep.id }).eq('id', day.id));
      return prep;
    },
    async updateBlockDay(id, patch) {
      const rows = must(await sb.from('block_days').update(patch).eq('id', id).select('id')) as { id: string }[];
      if (!rows.length) throw new Error('You do not have permission to edit this lift.');
    },
    async addBlockDay(blockId, weekday, label, focus) {
      must(await sb.from('block_days').insert({ block_id: blockId, weekday, label, focus, sprints: [] }).select('id'));
    },
    async updateBlockExercise(id, patch) {
      const rows = must(await sb.from('block_exercises').update(noEmptyRehabId(patch)).eq('id', id).select('id')) as { id: string }[];
      if (!rows.length) throw new Error('You do not have permission to edit this lift.');
    },
    async addBlockExercise(row) { must(await sb.from('block_exercises').insert(noEmptyRehabId(row)).select('id')); },
    async removeBlockExercise(id) {
      const r = await sb.from('set_logs').select('id', { count: 'exact', head: true }).eq('block_exercise_id', id);
      if (r.error) throw new Error(r.error.message);
      if ((r.count ?? 0) > 0) throw new Error(`Athletes already logged ${r.count} set${r.count === 1 ? '' : 's'} on this exercise, so it can't be removed. Swap the exercise instead, or set it to 0 sets for the weeks you don't want it.`);
      must(await sb.from('block_exercises').delete().eq('id', id).select('id'));
    },
    async assignmentsFor(personId) {
      let q = sb.from('block_assignments').select('*').eq('active', true);
      if (personId) q = q.eq('person_id', personId);
      return must(await q) as Assignment[];
    },
    async assignBlock(blockId, personIds, startDate) {
      if (!personIds.length) return 0;
      // Skip anyone already on this block (any start date), so a second tap can't restart him at Week 1.
      const on = must(await sb.from('block_assignments').select('person_id').eq('block_id', blockId).eq('active', true)) as { person_id: string }[];
      personIds = personIds.filter(id => !on.some(o => o.person_id === id));
      if (!personIds.length) return 0;
      const rows = personIds.map(person_id => ({ block_id: blockId, person_id, start_date: startDate }));
      const r = must(await sb.from('block_assignments').upsert(rows, { onConflict: 'block_id,person_id,start_date', ignoreDuplicates: true }).select('id')) as { id: string }[];
      return r.length;
    },
    async updateBlock(id, patch) {
      const rows = must(await sb.from('lift_blocks').update(patch).eq('id', id).select('id')) as { id: string }[];
      if (!rows.length) throw new Error('Not saved: you have view-only access.');
      if (patch.archived) must(await sb.from('block_assignments').update({ active: false }).eq('block_id', id).eq('active', true));
    },
    async deleteBlock(id) {
      const days = must(await sb.from('block_days').select('id').eq('block_id', id)) as { id: string }[];
      const ex = days.length ? must(await sb.from('block_exercises').select('id').in('block_day_id', days.map(d => d.id))) as { id: string }[] : [];
      if (ex.length) {
        const r = await sb.from('set_logs').select('id', { count: 'exact', head: true }).in('block_exercise_id', ex.map(e => e.id));
        if ((r.count ?? 0) > 0) throw new Error(`Athletes have already logged ${r.count} set${r.count === 1 ? '' : 's'} on this block, so it can't be deleted (that would erase their history). Archive it instead.`);
      }
      must(await sb.from('block_assignments').delete().eq('block_id', id));
      const rows = must(await sb.from('lift_blocks').delete().eq('id', id).select('id')) as { id: string }[];
      if (!rows.length) throw new Error('Not deleted: you have view-only access.');
    },
    async createBlock(name, weeks, opts) {
      const nb = must(await sb.from('lift_blocks').insert({ name: name.trim(), weeks, ...(opts?.template ? { is_template: true } : {}) }).select('id').single()) as { id: string };
      return nb.id;
    },
    async swapRequests({ open, personId }) {
      let q = sb.from('swap_requests').select('*');
      if (open) q = q.is('resolved_at', null);
      if (personId) q = q.eq('person_id', personId);
      const r = await q.order('created_at', { ascending: false }).limit(100);
      if (r.error) return []; // not set up yet
      return r.data as SwapRequest[];
    },
    async askSwap(r) { must(await sb.from('swap_requests').insert(r).select('id')); },
    async resolveSwap(id, reply) {
      const rows = must(await sb.from('swap_requests').update({ resolved_at: new Date().toISOString(), coach_reply: reply?.trim() || null }).eq('id', id).select('id')) as { id: string }[];
      if (!rows.length) throw new Error('Not saved: you have view-only access.');
    },
    async markAnnouncementsSeen(ids) { if (ids.length) await sb.rpc('mark_announcements_seen', { p_ids: ids }); },
    async announcementReads(ids) {
      if (!ids.length) return [];
      const r = await sb.from('announcement_reads').select('announcement_id, person_id').in('announcement_id', ids);
      return r.error ? [] : r.data as { announcement_id: string; person_id: string }[];
    },
    async copyBlock(blockId, name, opts) {
      const b = must(await sb.from('lift_blocks').select('*').eq('id', blockId).single()) as Record<string, unknown>;
      const nb = must(await sb.from('lift_blocks').insert({ name, notes: b.notes, weeks: b.weeks, date_moves: b.date_moves, ...(opts?.template ? { is_template: true } : {}) }).select('id').single()) as { id: string };
      const days = must(await sb.from('block_days').select('*').eq('block_id', blockId)) as Record<string, unknown>[];
      for (const d of days) {
        const { id: oldDay, block_id: _b, ...dayRest } = d;
        const nd = must(await sb.from('block_days').insert({ ...dayRest, block_id: nb.id }).select('id').single()) as { id: string };
        const ex = must(await sb.from('block_exercises').select('*').eq('block_day_id', oldDay as string)) as Record<string, unknown>[];
        if (ex.length) must(await sb.from('block_exercises').insert(ex.map(({ id: _i, block_day_id: _d, created_at: _c, created_by: _cb, ...rest }) => noEmptyRehabId({ ...rest, block_day_id: nd.id }))).select('id'));
      }
      return nb.id;
    },
    async endAssignment(id) { must(await sb.from('block_assignments').update({ active: false }).eq('id', id)); },
    async rehabSwitches(personId) {
      let q = sb.from('rehab_switches').select('*').eq('active', true);
      if (personId) q = q.eq('person_id', personId);
      return must(await q) as RehabSwitch[];
    },
    async setRehab(personId, blockExerciseId, on) {
      if (on) must(await sb.from('rehab_switches').insert({ person_id: personId, block_exercise_id: blockExerciseId }));
      else must(await sb.from('rehab_switches').update({ active: false }).eq('person_id', personId).eq('block_exercise_id', blockExerciseId).eq('active', true));
    },
    async setLogs({ personId, from, to, blockExerciseIds }) {
      let q = sb.from('current_set_logs').select('*').gte('log_date', from).lte('log_date', to);
      if (personId) q = q.eq('person_id', personId);
      if (blockExerciseIds?.length) q = q.in('block_exercise_id', blockExerciseIds);
      return must(await q.order('log_date', { ascending: false }).range(0, 4999)) as SetLog[];
    },
    async logSet(row) {
      // only send add-on columns when used, so logging still works before stage 22 is run
      const r: Record<string, unknown> = { ...row };
      if (!r.addons || !(r.addons as unknown[]).length) { delete r.addons; if (r.releaser_lb == null) delete r.releaser_lb; }
      return must(await sb.from('set_logs').insert(r).select().single()) as SetLog;
    },

    async listCategories() {
      return must(await sb.from('exercise_categories').select('*').order('sort_order')) as Category[];
    },
    async listExercises() {
      return must(await sb.from('exercises').select('*').order('name').range(0, 4999)) as Exercise[];
    },
    async saveExercise(id, e) {
      const r = id ? await sb.from('exercises').update(e).eq('id', id).select().single() : await sb.from('exercises').insert(e).select().single();
      if (r.error) throw new Error(cleanName(r.error.message));
      return r.data as Exercise;
    },
    async listDrills() {
      return must(await sb.from('throwing_drills').select('*').order('name')) as Drill[];
    },
    async saveDrill(id, d) {
      const r = id ? await sb.from('throwing_drills').update(d).eq('id', id).select().single() : await sb.from('throwing_drills').insert(d).select().single();
      if (r.error) throw new Error(cleanName(r.error.message));
      return r.data as Drill;
    },
    async prescribeGoods(rows) {
      if (!rows.length) return 0;
      const r = must(await sb.from('goods_items').insert(rows).select('id')) as { id: string }[];
      return r.length;
    },
    async removeGoods(ids) {
      if (!ids.length) return [];
      const r = must(await sb.from('goods_items').update({ active: false, retired_at: new Date().toISOString() }).in('id', ids).eq('active', true).select('id')) as { id: string }[];
      return r.map(x => x.id);
    },
    async clearGoods(personIds, sections) {
      const out: string[] = [];
      for (let i = 0; i < personIds.length; i += 50) {
        let q = sb.from('goods_items').update({ active: false, retired_at: new Date().toISOString() }).in('person_id', personIds.slice(i, i + 50)).eq('active', true);
        if (sections) q = q.in('section', sections);
        const r = must(await q.select('id')) as { id: string }[];
        out.push(...r.map(x => x.id));
      }
      return out;
    },
    async throwPrograms() { return must(await sb.from('throw_programs').select('id, name, active').order('name')) as ThrowProgram[]; },
    async throwDays(programId, from, to) {
      return must(await sb.from('throw_days').select('*').eq('program_id', programId).gte('day', from).lte('day', to).order('day')) as ThrowDay[];
    },
    async saveThrowDay(programId, day, d) {
      return must(await sb.from('throw_days').upsert({ program_id: programId, day, ...d, updated_at: new Date().toISOString() }, { onConflict: 'program_id,day' }).select().single()) as ThrowDay;
    },
    async copyThrowProgram(fromId, name) { return must(await sb.rpc('copy_throw_program', { p_from: fromId, p_name: name })) as string; },
    async throwAssignments() {
      return must(await sb.from('throw_assignments').select('person_id, program_id').is('retired_at', null)) as ThrowAssignment[];
    },
    async setThrowProgram(personId, programId) { must(await sb.rpc('set_throw_program', { p_person: personId, p_program: programId })); },
    async setThrowVelo(personId, mph) { must(await sb.from('people').update({ throw_velo: mph }).eq('id', personId).select('id')); },
    async throwLogs({ personId, from, to }) {
      let q = sb.from('current_throw_logs').select('*').gte('day', from).lte('day', to);
      if (personId) q = q.eq('person_id', personId);
      return must(await q.order('day', { ascending: false }).range(0, 4999)) as ThrowLog[];
    },
    async logThrow(row) { return must(await sb.from('throw_logs').insert(row).select().single()) as ThrowLog; },
    async myThrowing(personId, from, to) {
      const a = must(await sb.from('throw_assignments').select('program_id, throw_programs(id, name, active)').eq('person_id', personId).is('retired_at', null).maybeSingle()) as { program_id: string; throw_programs: ThrowProgram } | null;
      if (!a) return { program: null, days: [] };
      return { program: a.throw_programs, days: await this.throwDays(a.program_id, from, to) };
    },
    async pushPublicKey() { return must(await sb.rpc('push_public_key')) as string | null; },
    async savePushSubscription(endpoint, p256dh, auth, userAgent) {
      must(await sb.rpc('save_push_subscription', { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth, p_user_agent: userAgent }));
    },
    async sendTestPush() { must(await sb.rpc('send_me_test_push')); },
    async pushStatus() {
      const r = await sb.rpc('push_status');
      if (r.error) return null; // not set up yet
      return (r.data as { athletes: number; with_reminders: number }[])[0] ?? null;
    },
    async pushPeople() {
      const r = await sb.rpc('push_people');
      if (r.error) return [];
      return (r.data as (string | { push_people: string })[]).map(x => (typeof x === 'string' ? x : x.push_people));
    },
    async pushMine() { const r = await sb.rpc('push_mine'); return r.error ? true : !!r.data; },
    async pushAskAgain(personId) { must(await sb.rpc('push_ask_again', { p_person: personId })); },
    async announcements(day) {
      let q = sb.from('announcements').select('*').eq('active', true);
      q = day ? q.lte('starts_on', day).gte('ends_on', day) : q.gte('ends_on', addDays(isoDay(), -14));
      const r = await q.order('created_at', { ascending: false }).limit(20);
      if (r.error) return []; // table not set up yet
      return r.data as Announcement[];
    },
    async postAnnouncement(body, startsOn, endsOn) {
      must(await sb.from('announcements').insert({ body: body.trim(), starts_on: startsOn, ends_on: endsOn }).select('id'));
    },
    async removeAnnouncement(id) {
      const rows = must(await sb.from('announcements').update({ active: false }).eq('id', id).select('id')) as { id: string }[];
      if (!rows.length) throw new Error('Not removed: you have view-only access.');
    },
    async workLeaderboard() {
      const r = await sb.rpc('work_leaderboard');
      return r.error ? null : r.data as WorkRank[];
    },
    async myWork(from, to, personId) {
      const r = await sb.rpc('my_work', { p_from: from, p_to: to, ...(personId ? { p_person: personId } : {}) });
      return r.error ? null : r.data as WorkDay[];
    },
    async reorderGoods(ids) {
      const res = await Promise.all(ids.map((id, i) => sb.from('goods_items').update({ sort_order: (i + 1) * 10 }).eq('id', id).select('id')));
      for (const r of res) must(r);
      if (res.some(r => !(r.data ?? []).length)) throw new Error('Order not saved: you have view-only access.');
    },
    async restoreGoods(ids) {
      let n = 0;
      for (let i = 0; i < ids.length; i += 100) {
        const r = must(await sb.from('goods_items').update({ active: true, retired_at: null }).in('id', ids.slice(i, i + 100)).select('id')) as { id: string }[];
        n += r.length;
      }
      return n;
    },
    async lastLibrarySync() {
      const rows = must(await sb.from('library_sync_log').select('*').order('ran_at', { ascending: false }).limit(1)) as LibrarySync[];
      return rows[0] ?? null;
    },

    async listVideos(personId) {
      let q = sb.from('videos').select('id,youtube_id,title,published_at,recorded_on,video_type,person_id,match_status,match_note');
      if (personId) q = q.eq('person_id', personId).in('match_status', ['auto', 'manual']);
      return must(await q.order('recorded_on', { ascending: false }).order('published_at', { ascending: false }).range(0, 1999)) as Video[];
    },
    async updateVideo(id, patch) {
      const rows = must(await sb.from('videos').update(patch).eq('id', id).select('id')) as { id: string }[];
      if (!rows.length) throw new Error('You do not have permission to change that video.');
    },
    async rematchVideos() { return must(await sb.rpc('rematch_videos')) as number; },

    async sprintResults(personId) {
      let q = sb.from('sprint_results').select('*').is('retired_at', null);
      if (personId) q = q.eq('person_id', personId);
      return must(await q.order('run_date', { ascending: false }).range(0, 9999)) as SprintResult[];
    },
    async logSprint(r) {
      return must(await sb.from('sprint_results').insert({ source: 'app', ...r }).select().single()) as SprintResult;
    },
    async removeSprint(id) {
      const rows = must(await sb.from('sprint_results').update({ retired_at: new Date().toISOString() }).eq('id', id).select('id')) as { id: string }[];
      if (!rows.length) throw new Error('That time could not be removed.');
    },
    async sprintHistory(personId) { return must(await sb.rpc('sprint_history', { p_person: personId })) as SprintSession[]; },
    async sprintBoard() { return must(await sb.rpc('sprint_board')) as SprintSession[]; },
    async sprintSpotlight() {
      return (must(await sb.rpc('sprint_spotlight')) as SpotlightRow[]).map(r => ({ ...r, best: Number(r.best), prev_best: r.prev_best == null ? null : Number(r.prev_best), improved_by: r.improved_by == null ? null : Number(r.improved_by) }));
    },
  };
}

const realApi: Api = url && key ? liveApi(createClient(url, key)) : demoApi();

/**
 * Coach "Preview as athlete": while on, every write is skipped.
 * Check-ins and set logs come back looking saved so the screens behave
 * normally, but nothing reaches the database.
 */
let previewing = false;
export function setPreviewing(on: boolean) { previewing = on; }
const WRITES = new Set<string>([
  'signOut', 'addPerson', 'updatePerson', 'createGroup', 'setGroups', 'addGoal', 'saveCheckin',
  'savePrep', 'updateBlockDay', 'updateBlockExercise', 'addBlockExercise', 'removeBlockExercise', 'assignBlock', 'endAssignment', 'copyBlock', 'addBlockDay', 'updateBlock', 'deleteBlock', 'createBlock', 'askSwap', 'resolveSwap', 'markAnnouncementsSeen', 'setRehab', 'logSet', 'saveExercise', 'saveDrill',
  'updateVideo', 'rematchVideos', 'logSprint', 'removeSprint', 'prescribeGoods', 'removeGoods', 'clearGoods', 'restoreGoods', 'savePushSubscription', 'sendTestPush', 'pushAskAgain', 'postAnnouncement', 'removeAnnouncement', 'reorderGoods', 'saveThrowDay', 'copyThrowProgram', 'logThrow', 'setThrowProgram', 'setThrowVelo',
]);
const fakeSaved = (row: object) => ({
  id: `preview-${Math.random().toString(36).slice(2)}`, created_at: new Date().toISOString(),
  recorded_at: new Date().toISOString(), ...row,
});
export const api: Api = new Proxy(realApi, {
  get(target, prop, receiver) {
    const value = Reflect.get(target, prop, receiver);
    if (previewing && typeof prop === 'string' && WRITES.has(prop)) {
      if (prop === 'removeGoods' || prop === 'clearGoods') return async () => [];
      return async (arg?: object) => (prop === 'saveCheckin' || prop === 'logSet' || prop === 'logSprint') ? fakeSaved({ retired_at: null, ...(arg ?? {}) }) : undefined;
    }
    return typeof value === 'function' ? value.bind(target) : value;
  },
});

/** Set once listBlocks has loaded: true when stage 23 (rehab Library link) is in the database. */
let hasRehabLink = false;
/** Leave rehab_exercise_id out until stage 23 is run, so saving keeps working; drop the joined copies. */
function noEmptyRehabId<T extends object>(row: T): T {
  const r = { ...row } as Record<string, unknown>;
  delete r.rehab_exercise; delete r.exercise;
  if (!hasRehabLink || r.rehab_exercise_id === undefined) delete r.rehab_exercise_id;
  return r as T;
}
