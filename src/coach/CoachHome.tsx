import { CoachToday } from './Today';
import { Throwing } from './Throwing';
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { api, setPreviewing } from '../lib/api';
import { AthleteHome } from '../athlete/AthleteHome';
import { addDays, isoDay, prettyDay } from '../lib/dates';
import { RPE_FLAG_AT } from '../lib/rpe';
import { fullName, roleLabels, type Checkin, type Group, type Membership, type Person } from '../lib/types';
import { ErrorMsg, RpeBadge, TopBar } from '../ui/common';
import { PersonEditor } from './PersonEditor';
import { Library } from './Library';
import { Lifts } from './Lifts';
import { Videos } from './Videos';
import { Sprints } from './Sprints';

type Tab = 'today' | 'checkins' | 'lifts' | 'throwing' | 'sprints' | 'videos' | 'roster' | 'library';

export interface RosterData { people: Person[]; groups: Group[]; members: Membership[]; }

export function CoachHome({ me }: { me: Person }) {
  const [tab, setTab] = useState<Tab>('today');
  const [data, setData] = useState<RosterData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Person | 'new' | null>(null);
  const [previewAs, setPreviewAs] = useState<Person | null>(null);

  const reload = useCallback(async () => {
    try {
      const [people, groups, members] = await Promise.all([api.listPeople(), api.listGroups(), api.listMemberships()]);
      setData({ people, groups, members });
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const access = me.is_admin ? 'Admin' : me.coach_can_edit ? 'Coach' : 'Coach · view only';

  if (previewAs) return <AthletePreview person={previewAs} onExit={() => setPreviewAs(null)} />;

  return (
    <div className="shell wide">
      <TopBar me={me} sub={`${access}${api.mode === 'demo' ? ' · Demo mode' : ''}`} />
      <div className="tabs">
        <button className={`tab ${tab === 'today' ? 'on' : ''}`} onClick={() => setTab('today')}>Today</button>
        <button className={`tab ${tab === 'checkins' ? 'on' : ''}`} onClick={() => setTab('checkins')}>Check-ins</button>
        <button className={`tab ${tab === 'lifts' ? 'on' : ''}`} onClick={() => setTab('lifts')}>Lifts</button>
        <button className={`tab ${tab === 'throwing' ? 'on' : ''}`} onClick={() => setTab('throwing')}>Throwing</button>
        <button className={`tab ${tab === 'sprints' ? 'on' : ''}`} onClick={() => setTab('sprints')}>Sprints</button>
        <button className={`tab ${tab === 'videos' ? 'on' : ''}`} onClick={() => setTab('videos')}>Videos</button>
        <button className={`tab ${tab === 'roster' ? 'on' : ''}`} onClick={() => setTab('roster')}>Roster</button>
        <button className={`tab ${tab === 'library' ? 'on' : ''}`} onClick={() => setTab('library')}>Library</button>
        {data && (
          <select className="input preview-pick" value="" aria-label="Preview as athlete"
            onChange={e => { const p = data.people.find(x => x.id === e.target.value); if (p) { window.scrollTo(0, 0); setPreviewAs(p); } }}>
            <option value="">👁 Preview as athlete…</option>
            {data.people.filter(p => p.active && !p.is_coach)
              .sort((a, b) => Number(b.is_pitcher) - Number(a.is_pitcher) || a.last_name.localeCompare(b.last_name))
              .map(p => <option key={p.id} value={p.id}>{fullName(p)}{p.is_pitcher ? '' : ' (position)'}</option>)}
          </select>
        )}
      </div>
      <div className="content">
        <ErrorMsg error={error} />
        {tab === 'library' ? <Library me={me} /> : !data ? <div className="muted small">Loading…</div> : tab === 'today' ? <CoachToday me={me} data={data} onOpen={p => setEditing(p)} go={t => { setTab(t); window.scrollTo(0, 0); }} /> : tab === 'lifts' ? <Lifts me={me} data={data} /> : tab === 'throwing' ? <Throwing me={me} data={data} /> : tab === 'videos' ? <Videos me={me} data={data} /> : tab === 'sprints' ? <Sprints me={me} data={data} /> : tab === 'checkins'
          ? <CheckinBoard data={data} onOpen={p => setEditing(p)} />
          : <Roster me={me} data={data} onOpen={p => setEditing(p)} onAdd={() => setEditing('new')} />}
      </div>
      {editing && data && (
        <PersonEditor me={me} person={editing === 'new' ? null : editing} data={data}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />
      )}
    </div>
  );
}

type Filter = 'all' | 'pitchers' | 'position' | string; // string = group id

function useFilter(data: RosterData) {
  const [filter, setFilter] = useState<Filter>('all');
  const athletes = useMemo(() => data.people.filter(p => p.active && !p.is_coach), [data.people]);
  const shown = useMemo(() => athletes.filter(p => {
    if (filter === 'all') return true;
    if (filter === 'pitchers') return p.is_pitcher;
    if (filter === 'position') return p.is_position_player;
    return data.members.some(m => m.group_id === filter && m.person_id === p.id);
  }), [athletes, filter, data.members]);
  const chips = (
    <div className="chips">
      {([['all', 'Everyone'], ['pitchers', 'Pitchers'], ['position', 'Position players']] as [Filter, string][])
        .concat(data.groups.map(g => [g.id, g.name] as [Filter, string]))
        .map(([k, label]) => <button key={k} className={`toggle ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{label}</button>)}
    </div>
  );
  return { shown, chips };
}

function CheckinBoard({ data, onOpen }: { data: RosterData; onOpen: (p: Person) => void }) {
  const [day, setDay] = useState(isoDay());
  const [rows, setRows] = useState<Checkin[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { shown, chips } = useFilter(data);

  useEffect(() => { setRows(null); api.checkinsOn(day).then(setRows).catch(e => setError(e.message)); }, [day]);
  const [push, setPush] = useState<{ athletes: number; with_reminders: number } | null>(null);
  useEffect(() => { api.pushStatus().then(setPush).catch(() => setPush(null)); }, []);

  const byPerson = new Map((rows ?? []).map(c => [c.person_id, c]));
  const sorted = [...shown].sort((a, b) => {
    const ca = byPerson.get(a.id), cb = byPerson.get(b.id);
    if (!ca !== !cb) return ca ? -1 : 1;                       // checked in first
    if (ca && cb && ca.readiness !== cb.readiness) return (ca.readiness ?? 99) - (cb.readiness ?? 99); // lowest RPE first
    return a.last_name.localeCompare(b.last_name);
  });
  const done = shown.filter(p => byPerson.has(p.id));
  const flagged = done.filter(p => (byPerson.get(p.id)!.readiness ?? 99) <= RPE_FLAG_AT);
  const isToday = day === isoDay();

  return (
    <>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button className="btn ghost small" onClick={() => setDay(addDays(day, -1))}>‹</button>
          <span style={{ fontWeight: 600, minWidth: 130, textAlign: 'center' }}>{isToday ? 'Today' : prettyDay(day)}</span>
          <button className="btn ghost small" disabled={isToday} onClick={() => setDay(addDays(day, 1))}>›</button>
        </div>
        <WeightReportButton people={data.people} />
        <span className="small muted">{done.length} of {shown.length} checked in{flagged.length ? ` · ${flagged.length} at RPE ${RPE_FLAG_AT} or below` : ''}{push ? ` · 🔔 ${push.with_reminders} of ${push.athletes} have the 11 AM reminder on` : ''}</span>
      </div>
      {chips}
      <ErrorMsg error={error} />
      <div className="card scroll-x" style={{ padding: 6 }}>
        {!rows ? <div className="muted small" style={{ padding: 10 }}>Loading…</div> : (
          <table className="table">
            <thead><tr><th>Athlete</th><th>RPE</th><th>Weight</th><th>Note</th></tr></thead>
            <tbody>
              {sorted.map(p => {
                const c = byPerson.get(p.id);
                const low = c && (c.readiness ?? 99) <= RPE_FLAG_AT;
                return (
                  <tr key={p.id} className="click" onClick={() => onOpen(p)} style={low ? { boxShadow: 'inset 3px 0 0 #BB3A1C' } : undefined}>
                    <td><div style={{ fontWeight: 600 }}>{fullName(p)}</div><div className="small muted">{roleLabels(p).join(' · ')}</div></td>
                    <td><RpeBadge n={c?.readiness} /></td>
                    <td>{c?.bodyweight != null ? `${c.bodyweight} lb` : <span className="muted">–</span>}</td>
                    <td className="small" style={{ maxWidth: 320 }}>{c ? (c.note ?? '') : <span className="muted">Not checked in</span>}</td>
                  </tr>
                );
              })}
              {!sorted.length && <tr><td colSpan={4} className="muted small">No athletes in this view yet.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

function Roster({ me, data, onOpen, onAdd }: { me: Person; data: RosterData; onOpen: (p: Person) => void; onAdd: () => void }) {
  const [q, setQ] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const term = q.trim().toLowerCase();
  const list = data.people
    .filter(p => showInactive || p.active)
    .filter(p => !term || [fullName(p), p.email, ...p.aliases].some(s => s.toLowerCase().includes(term)));
  const coaches = list.filter(p => p.is_coach);
  const pros = list.filter(p => !p.is_coach && p.is_individual_pro);
  const athletes = list.filter(p => !p.is_coach && !p.is_individual_pro);
  const groupNames = (id: string) => data.members.filter(m => m.person_id === id).map(m => data.groups.find(g => g.id === m.group_id)?.name).filter(Boolean).join(', ');

  const section = (title: string, rows: Person[]) => (
    <>
      <div className="section-title">{title} ({rows.length})</div>
      <div className="card scroll-x" style={{ padding: 6 }}>
        <table className="table">
          <thead><tr><th>Name</th><th>Role</th><th>Groups</th><th>Signed in</th></tr></thead>
          <tbody>
            {rows.map(p => (
              <tr key={p.id} className="click" onClick={() => onOpen(p)} style={p.active ? undefined : { opacity: 0.5 }}>
                <td><div style={{ fontWeight: 600 }}>{fullName(p)}</div><div className="small muted">{p.email}</div></td>
                <td>{roleLabels(p).map(r => <span key={r} className={`chip ${r === 'Admin' ? 'gold' : ''}`}>{r}</span>)}{!p.active && <span className="chip">Inactive</span>}</td>
                <td className="small">{groupNames(p.id)}</td>
                <td className="small">{p.first_signed_in_at ? 'Yes' : <span className="muted">Not yet</span>}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={4} className="muted small">Nobody here yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );

  return (
    <>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <input className="input" style={{ maxWidth: 320 }} placeholder="Search name, email or alias" value={q} onChange={e => setQ(e.target.value)} />
        <div style={{ display: 'flex', gap: 8 }}>
          <button className={`toggle ${showInactive ? 'on' : ''}`} onClick={() => setShowInactive(s => !s)}>Show inactive</button>
          {me.is_admin && <button className="btn small" onClick={onAdd}>+ Add person</button>}
        </div>
      </div>
      {section('Athletes', athletes)}
      {section('Coaches', coaches)}
      {section('Individuals/Professional', pros)}
    </>
  );
}

/** Shows a player's home screen exactly as they see it. Writes are switched off while it's open. */
function AthletePreview({ person, onExit }: { person: Person; onExit: () => void }) {
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    setPreviewing(true);
    setReady(true);
    return () => setPreviewing(false);
  }, []);
  if (!ready) return null;
  return <AthleteHome me={person} preview={{ onExit }} />;
}

/** Builds the team weight report PDF on this device, then Share (Mail, Messages, Files…) or download it. */
function WeightReportButton({ people }: { people: Person[] }) {
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<{ blob: Blob; name: string; count: number; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);
  const make = async () => {
    setBusy(true); setError(null);
    try {
      const [{ buildWeightReport }, cis] = await Promise.all([import('./weightReport'), api.checkinsBetween('2020-01-01', isoDay())]);
      const out = await buildWeightReport(people, cis);
      setFile({ ...out, url: URL.createObjectURL(out.blob) });
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const share = async () => {
    if (!file) return;
    const f = new File([file.blob], file.name, { type: 'application/pdf' });
    try {
      if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f], title: file.name }); return; }
    } catch (e) { if ((e as Error).name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = file.url; a.download = file.name; a.click();
  };
  if (!file) return (
    <>
      <button className="btn ghost small" disabled={busy} onClick={make}>{busy ? 'Building report…' : '📄 Weight report (PDF)'}</button>
      {error && <span className="small" style={{ color: 'var(--red)' }}>{error}</span>}
    </>
  );
  return (
    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
      <button className="btn small" onClick={share}>Share / save PDF</button>
      <a className="btn ghost small" href={file.url} target="_blank" rel="noreferrer">Open</a>
      <span className="small muted">{file.count} athletes</span>
      <button className="btn ghost small" onClick={() => setFile(null)} aria-label="Close report">✕</button>
    </span>
  );
}
