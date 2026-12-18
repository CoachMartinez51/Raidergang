// Lift types + pure scheduling helpers (no database calls here).
import { addDays } from './dates';

export interface WeekRx { sets: number; reps: string; note?: string }

export interface BlockExercise {
  id: string;
  block_day_id: string;
  slot: string;
  sort_order: number;
  exercise_id: string | null;
  custom_name: string | null;
  video_url: string | null;
  rir: string | null;
  cue: string | null;
  rehab: string | null;
  /** Library exercise for the rehab option (gives it a name + video) */
  rehab_exercise_id?: string | null;
  rehab_exercise?: { name: string; video_url: string | null } | null;
  log_type: 'weight' | 'done' | 'result';
  result_label: string | null;
  weeks: (WeekRx | null)[];
  exercise?: { name: string; video_url: string | null } | null;
}

export interface PrepItem { name: string; exercise_id: string | null; video_url: string | null; dose?: string | null }
export interface LiftPrep { id: string; name: string; items: PrepItem[] }

export interface BlockDay {
  id: string;
  block_id: string;
  weekday: number;            // 1 = Monday
  label: string;
  focus: 'lower' | 'upper' | 'other';
  prep_id: string | null;
  warmup: string | null;
  sprints: string[];
  notes: string | null;
  exercises: BlockExercise[];
  prep?: LiftPrep | null;
}

export interface DateMove { week: number; weekday: number; moved_to: string }

export interface LiftBlock {
  id: string;
  name: string;
  notes: string | null;
  weeks: number;
  date_moves: DateMove[];
  archived: boolean;
  /** A saved starting point for new blocks; never assigned. */
  is_template?: boolean;
  days: BlockDay[];
}

export type BlockDayPatch = Partial<Pick<BlockDay, 'weekday' | 'label' | 'focus' | 'warmup' | 'sprints' | 'notes'>>;
export type BlockExercisePatch = Partial<Pick<BlockExercise, 'block_day_id' | 'slot' | 'sort_order' | 'exercise_id' | 'custom_name' | 'rir' | 'cue' | 'rehab' | 'rehab_exercise_id' | 'log_type' | 'result_label' | 'weeks'>>;
export type NewBlockExercise = Pick<BlockExercise, 'block_day_id' | 'slot' | 'sort_order' | 'exercise_id' | 'custom_name' | 'rir' | 'cue' | 'rehab' | 'log_type' | 'weeks'> & { rehab_exercise_id?: string | null };

export interface Assignment { id: string; block_id: string; person_id: string; start_date: string; active: boolean }

export interface SetLog {
  id: string;
  person_id: string;
  block_exercise_id: string;
  log_date: string;
  week: number;
  set_number: number;
  weight: number | null;
  result: string | null;
  done: boolean;
  used_rehab: boolean;
  exercise_name: string;
  prescribed: string | null;
  /** A band or bodyweight used instead of a weight for this set */
  alt?: AltOption | null;
  /** Bands / chains / releasers on top of the weight */
  addons?: AddonOption[] | null;
  /** Weight on the releasers (lb), when Weight Releasers is an add-on */
  releaser_lb?: number | null;
  /** AMRAP: reps done. ALAP: seconds held. */
  reps_done?: number | null;
  seconds_done?: number | null;
  created_at: string;
}

/** Options an athlete can pick in place of a weight (also band assistance, e.g. chin ups). */
export const ALT_OPTIONS = [
  'Bodyweight', 'Single Orange Band', 'Single Red Band', 'Single Green Band', 'Single Black Band',
  'Double Orange', 'Double Red', 'Double Green', 'Red & Orange', 'Green & Red',
] as const;
export type AltOption = (typeof ALT_OPTIONS)[number];

/** Add-ons that go on top of the weight (the weight stays): "100 + Orange Band". */
export const ADDON_OPTIONS = ['Orange Band', 'Red Band', 'Green Band', 'Chains', 'Weight Releasers'] as const;
export type AddonOption = (typeof ADDON_OPTIONS)[number];
export const ADDON_COLOR: Record<AddonOption, string> = {
  'Orange Band': '#E8833A', 'Red Band': '#D64545', 'Green Band': '#3FA34D', Chains: '#9AA0A6', 'Weight Releasers': '#7FA7D9',
};
/** "Orange Band + Weight Releasers (50 lb)" */
export const addonText = (l: Pick<SetLog, 'addons' | 'releaser_lb'>) =>
  (l.addons ?? []).map(a => (a === 'Weight Releasers' && l.releaser_lb ? `Weight Releasers (${l.releaser_lb} lb)` : a)).join(' + ');

/** AMRAP = log reps done; ALAP = log seconds held. */
export const amountMode = (reps: string | null | undefined): 'reps' | 'seconds' | null =>
  !reps ? null : /amrap/i.test(reps) ? 'reps' : /alap/i.test(reps) ? 'seconds' : null;

/** Anything logged on this set? */
export const setHasValue = (l: SetLog) =>
  l.done || l.weight != null || !!l.result || !!l.alt || l.reps_done != null || l.seconds_done != null;

/** Short text for one set: "185", "100 + Orange Band", "Red Band", "135 × 12", "45 sec". */
export function setText(l: SetLog): string {
  if (l.done && l.weight == null && !l.alt && l.reps_done == null && l.seconds_done == null && !l.result) return '✓';
  const add = !l.alt && l.addons?.length ? addonText(l) : '';
  const base = l.alt ?? (l.weight != null ? String(l.weight) : l.result ?? '');
  const main = add ? (base ? `${base} + ${add}` : `+ ${add}`) : base;
  const amt = l.reps_done != null ? `${l.reps_done} reps` : l.seconds_done != null ? `${l.seconds_done} sec` : '';
  return [main, amt].filter(Boolean).join(main && amt ? ' × ' : '');
}

export interface RehabSwitch { id: string; person_id: string; block_exercise_id: string; active: boolean }

export const WEEKDAY_SHORT = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WEEKDAY_LONG = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The rehab option's name without a typed "Rehab = " in front. */
export const rehabName = (e: BlockExercise) => e.rehab_exercise?.name ?? (e.rehab ? e.rehab.replace(/^\s*rehab\s*=\s*/i, '') : '');
export const rehabVideo = (e: BlockExercise) => e.rehab_exercise?.video_url ?? null;

export const exName = (e: BlockExercise) => e.exercise?.name ?? e.custom_name ?? 'Exercise';
// The Library's link wins, so fixing a video in the Library updates every lift that uses it.
export const exVideo = (e: BlockExercise) => e.exercise?.video_url || e.video_url || null;

export const isoWeekday = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  const wd = new Date(y, m - 1, d).getDay();
  return wd === 0 ? 7 : wd;
};

const daysBetween = (a: string, b: string) => {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
};

/** Which week of the block a date falls in (1-based), or null if outside the block. */
export function weekOf(start: string, weeks: number, date: string): number | null {
  const n = daysBetween(start, date);
  if (n < 0) return null;
  const w = Math.floor(n / 7) + 1;
  return w <= weeks ? w : null;
}

/** The calendar date a block day lands on in a given week, after holiday moves. */
export function dateFor(start: string, block: Pick<LiftBlock, 'date_moves'>, week: number, weekday: number): string {
  const moved = block.date_moves.find(m => m.week === week && m.weekday === weekday);
  return moved ? moved.moved_to : addDays(start, (week - 1) * 7 + (weekday - 1));
}

export interface Scheduled { assignment: Assignment; block: LiftBlock; week: number; day: BlockDay | null }

/** Finds the lift for a date: the newest active assignment whose block covers it. */
export function scheduleFor(date: string, assignments: Assignment[], blocks: LiftBlock[]): Scheduled | null {
  const sorted = [...assignments].filter(a => a.active).sort((a, b) => b.start_date.localeCompare(a.start_date));
  for (const a of sorted) {
    const block = blocks.find(b => b.id === a.block_id);
    if (!block) continue;
    // a date can belong to the week before if a moved day spills over (e.g. Saturday)
    const week = weekOf(a.start_date, block.weeks, date);
    if (!week) continue;
    const day = block.days.find(d => dateFor(a.start_date, block, week, d.weekday) === date) ?? null;
    return { assignment: a, block, week, day };
  }
  return null;
}

export function prescription(e: BlockExercise, week: number): WeekRx | null {
  return e.weeks[week - 1] ?? null;
}

/** Sets that count toward "x / y sets" and Work points. A check-off item with nothing to enter per set
 *  (no AMRAP / ALAP) is one checkbox, so it counts as 1 — same rule as the server (_work_days). */
export function countedSets(e: BlockExercise, week: number): number {
  const w = prescription(e, week);
  if (!w) return 0;
  const n = Math.max(0, w.sets ?? 0);
  return e.log_type === 'done' && amountMode(w.reps) == null ? Math.min(n, 1) : n;
}

/** Distinct sets logged toward countedSets for this day's exercises. */
export function countedDone(exercises: BlockExercise[], week: number, logs: SetLog[]): number {
  const keys = new Set<string>();
  for (const l of logs) {
    const e = exercises.find(x => x.id === l.block_exercise_id);
    if (e && setHasValue(l) && l.set_number >= 1 && l.set_number <= countedSets(e, week)) keys.add(`${l.block_exercise_id}|${l.set_number}`);
  }
  return keys.size;
}

export function rxText(e: BlockExercise, week: number): string {
  const w = prescription(e, week);
  if (!w) return '';
  const base = w.sets > 1 || /^\d/.test(w.reps) ? `${w.sets} x ${w.reps}` : w.reps;
  return [base, e.rir].filter(Boolean).join(' · ');
}

/** A, B, C… blocks from slots (A1, A2 → block A), in order. */
export function groupBlocks<T extends { slot: string }>(items: T[]): { letter: string; items: T[] }[] {
  const out: { letter: string; items: T[] }[] = [];
  for (const it of items) {
    const letter = (it.slot.match(/^[A-Za-z]+/)?.[0] ?? '?').toUpperCase();
    const g = out.find(b => b.letter === letter);
    if (g) g.items.push(it); else out.push({ letter, items: [it] });
  }
  return out;
}
/** How a block's exercises are paired, from how many it has. */
export const pairing = (n: number) => (n >= 3 ? 'Circuit' : n === 2 ? 'Superset' : 'Straight sets');
