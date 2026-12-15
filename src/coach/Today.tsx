import { useEffect, useState } from 'react';
import { AnnouncementComposer } from '../ui/Announcements';
import { SwapInbox } from '../ui/Swaps';
import { api } from '../lib/api';
import { addDays, isoDay, prettyDay } from '../lib/dates';
import { scheduleFor, setHasValue, type Assignment, type LiftBlock, type SetLog } from '../lib/lifts';
import { RPE_FLAG_AT } from '../lib/rpe';
import type { ThrowAssignment, ThrowDay, ThrowLog } from '../lib/throwing';
import { fullName, type Checkin, type Person } from '../lib/types';
import { RpeBadge } from '../ui/common';
import { Medalists } from '../ui/Sprints';
import { Section, useLeader, WorkLeaderboard } from '../ui/Work';
import type { RosterData } from './CoachHome';

interface DayData {
  checkins: Checkin[];
  blocks: LiftBlock[]; assigns: Assignment[]; logs: SetLog[];
  throwAssign: ThrowAssignment[]; throwPlan: Map<string, ThrowDay>; throwLogs: ThrowLog[];
}

/** Coach → Today: the whole day on one screen. Tap a name to open his card. */
export function CoachToday({ me, data, onOpen, go }: {
  me: Person; data: RosterData; onOpen: (p: Person) => void; go: (tab: 'checkins' | 'lifts' | 'throwing' | 'sprints') => void;
}) {
  const today = isoDay();
  const [d, setD] = useState<DayData | null>(null);
  useEffect(() => {
    const safe = <T,>(p: Promise<T>, empty: T) => p.catch(() => empty);
    Promise.all([
      safe(api.checkinsOn(today), [] as Checkin[]),
      safe(api.listBlocks(), [] as LiftBlock[]), safe(api.assignmentsFor(null), [] as Assignment[]),
      safe(api.setLogs({ from: today, to: today }), [] as SetLog[]),
      safe(api.throwAssignments(), [] as ThrowAssignment[]),
      safe(api.throwPrograms().then(ps => Promise.all(ps.map(p => api.throwDays(p.id, today, today)))).then(x => x.flat()), [] as ThrowDay[]),
      safe(api.throwLogs({ personId: null, from: today, to: today }), [] as ThrowLog[]),
    ]).then(([checkins, blocks, assigns, logs, throwAssign, days, throwLogs]) =>
      setD({ checkins, blocks, assigns, logs, throwAssign, throwPlan: new Map(days.map(x => [x.program_id, x])), throwLogs }));
  }, [today]);

  const athletes = data.people.filter(p => p.active && !p.is_coach).sort((a, b) => a.last_name.localeCompare(b.last_name));
  const leader = useLeader();
  if (!d) return <div className="small muted">Loading today…</div>;

  // Check-ins
  const ci = new Map(d.checkins.map(c => [c.person_id, c]));
  const notIn = athletes.filter(p => !ci.has(p.id));
  const low = athletes.filter(p => (ci.get(p.id)?.readiness ?? 99) <= RPE_FLAG_AT);

  // Lifts
  const lifting = athletes.map(p => {
    const s = scheduleFor(today, d.assigns.filter(a => a.person_id === p.id), d.blocks);
    return { p, s, n: d.logs.filter(l => l.person_id === p.id && setHasValue(l)).length };
  }).filter(r => r.s?.day);
  const liftedN = lifting.filter(r => r.n > 0).length;

  // Throwing
  const throwers = athletes.filter(p => p.is_pitcher).map(p => {
    const pid = d.throwAssign.find(a => a.person_id === p.id)?.program_id;
    const day = pid ? d.throwPlan.get(pid) ?? null : null;
    return { p, day, log: d.throwLogs.find(l => l.person_id === p.id) ?? null };
  }).filter(r => r.day && r.day.kind !== 'Off');
  const thrownN = throwers.filter(r => r.log?.done).length;
  const notes = d.throwLogs.filter(l => l.feel);

  const Name = ({ p, extra }: { p: Person; extra?: React.ReactNode }) => (
    <button className="name-chip" onClick={() => onOpen(p)}>{fullName(p)}{extra}</button>
  );
  const Stat = ({ n, of, label }: { n: number; of: number; label: string }) => (
    <div className="stat"><b>{n}<span className="muted"> / {of}</span></b><span>{label}</span></div>
  );

  const notYet = lifting.filter(r => !r.n);
  const notThrown = throwers.filter(r => !r.log?.done);
  return (
    <>
      <div className="row"><h2 style={{ margin: 0, fontFamily: "'Space Grotesk', Inter, sans-serif", fontSize: 22 }}>{prettyDay(today, { weekday: 'long', month: 'short', day: 'numeric' })}</h2></div>
      <div className="stat-row">
        <Stat n={athletes.length - notIn.length} of={athletes.length} label="checked in" />
        <Stat n={liftedN} of={lifting.length} label="lifted" />
        <Stat n={thrownN} of={throwers.length} label="threw (checked off)" />
      </div>
      <HeadsUp athletes={athletes} onOpen={onOpen} />
      <SwapInbox me={me} people={data.people} onOpen={onOpen} />
      <AnnouncementComposer me={me} people={data.people} />

      <Section id="coach-checkins" title="Check-Ins"
        peek={<>{athletes.length - notIn.length} of {athletes.length} in{low.length ? <> · <b style={{ color: 'var(--gold)' }}>{low.length} at RPE {RPE_FLAG_AT} or below</b></> : ''}</>}>
        {low.length > 0 && (
          <div className="flag-box">
            <span className="small" style={{ fontWeight: 700 }}>RPE {RPE_FLAG_AT} or below</span>
            <div className="chips">{low.map(p => <Name key={p.id} p={p} extra={<RpeBadge n={ci.get(p.id)!.readiness} />} />)}</div>
          </div>
        )}
        {notIn.length ? (
          <>
            <span className="small muted">Not checked in yet ({notIn.length})</span>
            <div className="chips">{notIn.map(p => <Name key={p.id} p={p} />)}</div>
          </>
        ) : <span className="small" style={{ color: 'var(--green-text)' }}>✓ Everyone has checked in.</span>}
        <button className="link-btn" style={{ alignSelf: 'flex-start' }} onClick={() => go('checkins')}>All check-ins ›</button>
      </Section>

      <Section id="coach-lifts" title="Lifts"
        peek={!lifting.length ? 'No lift scheduled today' : `${liftedN} of ${lifting.length} logged · ${lifting[0].s!.block.name} Wk ${lifting[0].s!.week}`}>
        {!lifting.length ? <span className="small muted">No lift scheduled today.</span> : (
          <>
            <span className="small muted">{lifting[0].s!.block.name} · Week {lifting[0].s!.week} · {lifting[0].s!.day!.label}</span>
            {notYet.length ? (
              <>
                <span className="small muted">Haven't logged a set yet ({notYet.length})</span>
                <div className="chips">{notYet.map(r => <Name key={r.p.id} p={r.p} />)}</div>
              </>
            ) : <span className="small" style={{ color: 'var(--green-text)' }}>✓ Everyone has logged.</span>}
          </>
        )}
        <button className="link-btn" style={{ alignSelf: 'flex-start' }} onClick={() => go('lifts')}>Who lifted ›</button>
      </Section>

      <Section id="coach-throwing" title="Throwing"
        peek={!throwers.length ? 'Nobody throws today' : `${thrownN} of ${throwers.length} checked off${notes.length ? ` · ${notes.length} note${notes.length === 1 ? '' : 's'}` : ''}`}>
        {!throwers.length ? <span className="small muted">Nobody is scheduled to throw today.</span> : notThrown.length > 0 && (
          <>
            <span className="small muted">Not checked off yet ({notThrown.length})</span>
            <div className="chips">{notThrown.map(r => <Name key={r.p.id} p={r.p} />)}</div>
          </>
        )}
        {notes.length > 0 && <span className="small muted">How it felt</span>}
        {notes.map(l => {
          const p = data.people.find(x => x.id === l.person_id);
          return (
            <div key={l.id} className="log-row" style={{ borderTop: 'none', paddingTop: 0 }}>
              <button className="link-btn" style={{ alignSelf: 'flex-start', padding: 0, color: 'var(--text)' }} onClick={() => p && onOpen(p)}>{p ? fullName(p) : 'Athlete'}</button>
              <div className="feel">"{l.feel}"</div>
            </div>
          );
        })}
        <button className="link-btn" style={{ alignSelf: 'flex-start' }} onClick={() => go('throwing')}>Throw logs ›</button>
      </Section>

      <Section id="coach-work" title="Work Leaderboard" peek={leader ?? 'Points for check-ins and lifts'}>
        <WorkLeaderboard me={me} />
      </Section>

      <Section id="coach-medalists" title="The Medalists" peek="This week's sprint board and medals">
        <Medalists me={me} />
      </Section>
    </>
  );
}

/** Weight drop that gets a heads-up (lb, within about a week). */
const DROP_LB = 3;

/** Flags worth a conversation: low RPE two days running, or weight down 3+ lb in a week. */
function HeadsUp({ athletes, onOpen }: { athletes: Person[]; onOpen: (p: Person) => void }) {
  const today = isoDay();
  const [cis, setCis] = useState<Checkin[] | null>(null);
  useEffect(() => { api.checkinsBetween(addDays(today, -9), today).then(setCis).catch(() => setCis([])); }, [today]);
  if (!cis) return null;
  const rows: { p: Person; text: string }[] = [];
  for (const p of athletes) {
    const mine = cis.filter(c => c.person_id === p.id).sort((a, b) => b.checkin_date.localeCompare(a.checkin_date));
    const [a, b] = mine;
    if (a && b && a.checkin_date >= addDays(today, -1) && b.checkin_date === addDays(a.checkin_date, -1)
      && (a.readiness ?? 99) <= RPE_FLAG_AT && (b.readiness ?? 99) <= RPE_FLAG_AT) {
      rows.push({ p, text: `RPE ${b.readiness} then ${a.readiness}: low two days in a row` });
    }
    const w = mine.filter(c => c.bodyweight != null);
    const last = w[0];
    if (last && last.checkin_date >= addDays(today, -1)) {
      const before = w.filter(c => c.checkin_date < last.checkin_date && c.checkin_date >= addDays(last.checkin_date, -7));
      const top = before.reduce<Checkin | null>((m, c) => (!m || c.bodyweight! > m.bodyweight! ? c : m), null);
      if (top && top.bodyweight! - last.bodyweight! >= DROP_LB) {
        rows.push({ p, text: `Weight down ${(top.bodyweight! - last.bodyweight!).toFixed(1)} lb (${top.bodyweight} on ${prettyDay(top.checkin_date)} → ${last.bodyweight})` });
      }
    }
  }
  if (!rows.length) return null;
  return (
    <Section id="coach-headsup" title="⚠️ Heads Up" peek={`${rows.length} worth a conversation`} defaultOpen accent>
      {rows.map((r, i) => (
        <div key={i} className="heads-up-row">
          <button className="name-chip" onClick={() => onOpen(r.p)}>{fullName(r.p)}</button>
          <span className="small">{r.text}</span>
        </div>
      ))}
    </Section>
  );
}
