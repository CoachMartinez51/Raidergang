import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { addDays, isoDay, prettyDay } from '../lib/dates';
import { setHasValue, type SetLog } from '../lib/lifts';
import { MEDAL_ICON, mondayOf, type SprintSession } from '../lib/sprints';
import type { Checkin, Person } from '../lib/types';

interface Sum {
  from: string; to: string; daysSoFar: number;
  checkins: number; streak: number;
  firstW: number | null; lastW: number | null;
  sets: number; liftDays: number;
  sprints: SprintSession[];
  points: number | null;
}

/** Check-in streak: consecutive days ending today (or yesterday, if today isn't in yet). */
function streakOf(dates: Set<string>, today: string) {
  let d = dates.has(today) ? today : addDays(today, -1), n = 0;
  while (dates.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

/**
 * "Your week": check-ins, streak, weight change, sets logged and sprint medals.
 * recap = last full week (shown on Today Sunday + Monday); otherwise this week so far (Me tab).
 */
export function WeekSummary({ me, recap }: { me: Person; recap?: boolean }) {
  const today = isoDay();
  const from = recap ? mondayOf(isoWeekdaySun(today) ? today : addDays(today, -7)) : mondayOf(today);
  const to = addDays(from, 6);
  const [sum, setSum] = useState<Sum | null>(null);

  useEffect(() => {
    let off = false;
    Promise.all([
      api.checkinHistory(me.id, 75).catch(() => [] as Checkin[]),
      api.setLogs({ personId: me.id, from, to }).catch(() => [] as SetLog[]),
      api.sprintHistory(me.id).catch(() => [] as SprintSession[]),
      to < '2026-11-23' ? Promise.resolve(null) : api.myWork(from, to).catch(() => null),   // points count from Nov 23 (app launch)
    ]).then(([cis, logs, sprints, work]) => {
      if (off) return;
      const inWeek = cis.filter(c => c.checkin_date >= from && c.checkin_date <= to).sort((a, b) => a.checkin_date.localeCompare(b.checkin_date));
      const ws = inWeek.filter(c => c.bodyweight != null);
      const done = logs.filter(setHasValue);
      setSum({
        from, to, daysSoFar: Math.min(7, Math.round((Date.parse(today < to ? today : to) - Date.parse(from)) / 864e5) + 1),
        checkins: new Set(inWeek.map(c => c.checkin_date)).size,
        streak: streakOf(new Set(cis.map(c => c.checkin_date)), today),
        firstW: ws[0]?.bodyweight ?? null, lastW: ws.at(-1)?.bodyweight ?? null,
        sets: new Set(done.map(l => `${l.block_exercise_id}|${l.log_date}|${l.set_number}`)).size,
        liftDays: new Set(done.map(l => l.log_date)).size,
        sprints: sprints.filter(s => s.session_date >= from && s.session_date <= to),
        points: work ? work.reduce((a, w) => a + w.pts, 0) + (work.some(w => w.perfect_week) ? 3 : 0) : null,
      });
    });
    return () => { off = true; };
  }, [me.id, from, to, today]);

  if (!sum) return null;
  const diff = sum.firstW != null && sum.lastW != null && sum.firstW !== sum.lastW ? +(sum.lastW - sum.firstW).toFixed(1) : null;
  const sprint = sum.sprints.sort((a, b) => a.best - b.best)[0];
  const range = `${prettyDay(sum.from, { month: 'short', day: 'numeric' })} – ${prettyDay(sum.to, { month: 'short', day: 'numeric' })}`;
  return (
    <div className="card" style={{ gap: 10 }}>
      <div className="row"><h2>{recap ? 'Your Week' : 'This Week So Far'}</h2><span className="small muted">{range}</span></div>
      <div className="week-sum">
        {sum.points != null && <div><b>{sum.points}<span className="small muted">/30</span></b><span className="small muted">work points</span></div>}
        <div><b>{sum.checkins}<span className="small muted">/{recap ? 7 : sum.daysSoFar}</span></b><span className="small muted">check-ins</span></div>
        <div><b>{sum.streak ? `🔥 ${sum.streak}` : '0'}</b><span className="small muted">day streak</span></div>
        <div><b>{sum.lastW ?? '—'}{sum.lastW != null && <span className="small muted"> lb</span>}</b>
          <span className="small muted">{diff != null ? `${diff > 0 ? '+' : ''}${diff} lb this week` : 'weight'}{me.goal_weight ? ` · goal ${me.goal_weight}` : ''}</span></div>
        <div><b>{sum.sets}</b><span className="small muted">sets logged · {sum.liftDays} lift day{sum.liftDays === 1 ? '' : 's'}</span></div>
        {sprint && <div><b>{sprint.medal ? MEDAL_ICON[sprint.medal] + ' ' : ''}{sprint.best.toFixed(2)}s</b><span className="small muted">{sprint.sprint} sprint{sprint.medal ? (sprint.final ? '' : ' · live') : ''}</span></div>}
      </div>
    </div>
  );
}

const isoWeekdaySun = (iso: string) => new Date(iso + 'T12:00:00').getDay() === 0;
