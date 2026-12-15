import { useEffect, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import type { Person, WorkDay, WorkRank } from '../lib/types';

/** Points: check-in 1 · more than half the lift 3 · whole lift 5 · perfect week +3 (30 max in a 4-lift week). */
export const WORK_KEY = 'Daily Check-In 1 · Over Half Your Lift 3 · Whole Lift 5 · Perfect Week +3 · Max 30 a week';
const ordinal = (n: number) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

/** Today tab: what he's earned today and what's left. Hidden until stage 24 is run. */
export function TodaysWork({ me, day }: { me: Person; day: string }) {
  const [w, setW] = useState<WorkDay | null | undefined>(undefined);
  useEffect(() => { api.myWork(day, day).then(r => setW(r ? r.find(x => x.day === day) ?? null : null)).catch(() => setW(null)); }, [me.id, day]);
  if (!w) return null;
  const max = w.lift_day ? 6 : 1;
  const left: string[] = [];
  if (!w.checkin) left.push('your check-in');
  if (w.lift_day && w.logged === 0) left.push('your lift');
  else if (w.lift_day && w.logged < w.prescribed) left.push(`${w.prescribed - w.logged} set${w.prescribed - w.logged === 1 ? '' : 's'} of your lift`);
  const liftMark = !w.lift_day ? null : w.logged >= w.prescribed ? 'y' : w.logged * 2 > w.prescribed ? 'h' : w.logged ? 'p' : 'n';
  const liftPts = !w.lift_day ? 0 : w.logged >= w.prescribed ? 5 : w.logged * 2 > w.prescribed ? 3 : 0;
  return (
    <div className="card work-today">
      <div className="row"><h2>Today's Work</h2><span className="work-pts"><b>{w.pts}</b> / {max} pts</span></div>
      <div className="work-item"><Mark k={w.checkin ? 'y' : 'n'} /><span>Daily Check-In</span><b>+1</b></div>
      {w.lift_day && (
        <div className="work-item"><Mark k={liftMark!} /><span>Lift{w.logged ? ` · ${w.logged} of ${w.prescribed} sets` : ''}</span><b>+{liftPts || 5}</b></div>
      )}
      <div className={`work-left ${left.length ? '' : 'done'}`}>{left.length ? `You have ${left.join(' and ')} left.` : 'All done for today ✓'}</div>
    </div>
  );
}
function Mark({ k }: { k: string }) {
  return <span className={`work-mark ${k}`} aria-hidden="true">{k === 'y' ? '✓' : k === 'h' || k === 'p' ? '◐' : '○'}</span>;
}

/** Work Leaderboard: place, full name, total points. Top 5 plus your own row; "Show everyone" opens the full list. */
export function WorkLeaderboard({ me }: { me: Person }) {
  const [rows, setRows] = useState<WorkRank[] | null | undefined>(undefined);
  const [all, setAll] = useState(false);
  useEffect(() => { api.workLeaderboard().then(setRows).catch(() => setRows(null)); }, []);
  if (rows === undefined) return <div className="small muted">Loading…</div>;
  if (rows === null) return <div className="small muted">The Work Leaderboard starts once Coach finishes setting it up.</div>;
  const mine = rows.findIndex(r => r.person_id === me.id);
  const top = all ? rows : rows.slice(0, 5);
  const showMine = !all && mine >= 5;
  const row = (r: WorkRank) => (
    <div key={r.person_id} className={`work-row ${r.person_id === me.id ? 'me' : ''} ${r.place <= 3 ? 'top' : ''}`}>
      <span className="work-place">{ordinal(r.place)}</span>
      <span className="work-name">{r.place === 1 ? '🥇 ' : r.place === 2 ? '🥈 ' : r.place === 3 ? '🥉 ' : ''}{r.name}{r.person_id === me.id ? ' (you)' : ''}</span>
      <b>{r.points}</b><span className="small muted">pts</span>
    </div>
  );
  return (
    <div className="work-board">
      <div className="row"><h3>Work Leaderboard</h3><span className="small muted">{rows.length} athletes</span></div>
      {top.map(row)}
      {showMine && <><div className="work-gap">· · ·</div>{row(rows[mine])}</>}
      {rows.length > 5 && <button className="link-btn small" style={{ alignSelf: 'flex-start' }} onClick={() => setAll(a => !a)}>{all ? 'Show top 5' : `Show everyone (${rows.length})`}</button>}
      <span className="small muted">{WORK_KEY}</span>
    </div>
  );
}

/** Leader line for a section peek: "1st Nate Shaw · 47 pts". */
export function useLeader() {
  const [txt, setTxt] = useState<string | null>(null);
  useEffect(() => { api.workLeaderboard().then(r => { const t = r?.[0]; setTxt(t ? `1st ${t.name} · ${t.points} pts` : null); }).catch(() => {}); }, []);
  return txt;
}

/** Your place for the section peek: "6th · 112 pts". */
export function useMyPlace(me: Person) {
  const [txt, setTxt] = useState<string | null>(null);
  useEffect(() => {
    api.workLeaderboard().then(r => {
      const m = r?.find(x => x.person_id === me.id);
      setTxt(m ? `${ordinal(m.place)} · ${m.points} pts` : null);
    }).catch(() => {});
  }, [me.id]);
  return txt;
}

/** A tap-to-open section with a one-line peek. Remembers open/closed on this phone. */
export function Section({ id, title, peek, children, open: forced, defaultOpen = false, accent }: {
  id: string; title: string; peek?: ReactNode; children: ReactNode; open?: boolean; defaultOpen?: boolean; accent?: boolean;
}) {
  const key = `rg-me-${id}`;
  const [open, setOpen] = useState(() => { try { const v = localStorage.getItem(key); return v == null ? defaultOpen : v === '1'; } catch { return defaultOpen; } });
  useEffect(() => { if (forced) setOpen(true); }, [forced]);
  const toggle = () => setOpen(o => { try { localStorage.setItem(key, o ? '0' : '1'); } catch { /* ignore */ } return !o; });
  return (
    <section id={id} className={`me-sec anchor ${open ? 'open' : ''} ${accent ? 'accent' : ''}`}>
      <button className="me-sec-head" aria-expanded={open} onClick={toggle}>
        <span className="me-sec-text"><span className="me-sec-title">{title}</span>{peek && <span className="me-sec-peek">{peek}</span>}</span>
        <span className="me-sec-arrow" aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && <div className="me-sec-body">{children}</div>}
    </section>
  );
}
