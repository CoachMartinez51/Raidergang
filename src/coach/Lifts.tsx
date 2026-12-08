import { Fragment, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { addDays, isoDay, prettyDay } from '../lib/dates';
import {
  exName, isoWeekday, rehabName, rehabVideo, rxText, scheduleFor, setHasValue, setText, WEEKDAY_LONG,
  type Assignment, type LiftBlock, type SetLog,
} from '../lib/lifts';
import { fullName, type Person } from '../lib/types';
import { ErrorMsg } from '../ui/common';
import { BlockPlanner } from './BlockPlanner';
import { BlockBoard } from './BlockBoard';
import { PrintBlock } from '../ui/PrintBlock';
import type { RosterData } from './CoachHome';

type View = 'today' | 'blocks';

export function Lifts({ me, data }: { me: Person; data: RosterData }) {
  const [view, setView] = useState<View>('today');
  const [blocks, setBlocks] = useState<LiftBlock[] | null>(null);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const reload = () => Promise.all([api.listBlocks(), api.assignmentsFor(null)])
    .then(([b, a]) => { setBlocks(b); setAssignments(a); }).catch(e => setError(e.message));
  useEffect(() => { reload(); }, []);

  return (
    <>
      <div className="chips">
        <button className={`toggle ${view === 'today' ? 'on' : ''}`} onClick={() => setView('today')}>Who lifted</button>
        <button className={`toggle ${view === 'blocks' ? 'on' : ''}`} onClick={() => setView('blocks')}>Blocks & assigning</button>
      </div>
      <ErrorMsg error={error} />
      {!blocks ? <div className="small muted">Loading…</div> : view === 'today'
        ? <WhoLifted data={data} blocks={blocks} assignments={assignments} />
        : <Blocks me={me} data={data} blocks={blocks} assignments={assignments} onChanged={reload} />}
    </>
  );
}

function WhoLifted({ data, blocks, assignments }: { data: RosterData; blocks: LiftBlock[]; assignments: Assignment[] }) {
  const [day, setDay] = useState(isoDay());
  const [logs, setLogs] = useState<SetLog[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { setLogs(null); api.setLogs({ from: day, to: day }).then(setLogs).catch(() => setLogs([])); }, [day]);

  const athletes = data.people.filter(p => p.active && !p.is_coach);
  const rows = athletes.map(p => {
    const s = scheduleFor(day, assignments.filter(a => a.person_id === p.id), blocks);
    const mine = (logs ?? []).filter(l => l.person_id === p.id);
    const total = s?.day ? s.day.exercises.reduce((n, e) => n + (e.weeks[s.week - 1] ? (e.log_type === 'done' ? 1 : e.weeks[s.week - 1]!.sets) : 0), 0) : 0;
    const logged = mine.filter(setHasValue).length;
    return { p, s, mine, total, logged };
  }).filter(r => r.s?.day).sort((a, b) => (b.logged / (b.total || 1)) - (a.logged / (a.total || 1)) || a.p.last_name.localeCompare(b.p.last_name));
  const isToday = day === isoDay();

  return (
    <>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button className="btn ghost small" onClick={() => setDay(addDays(day, -1))}>‹</button>
          <span style={{ fontWeight: 600, minWidth: 130, textAlign: 'center' }}>{isToday ? 'Today' : prettyDay(day)}</span>
          <button className="btn ghost small" disabled={isToday} onClick={() => setDay(addDays(day, 1))}>›</button>
        </div>
        <span className="small muted">{rows.filter(r => r.logged > 0).length} of {rows.length} have logged</span>
      </div>
      {!rows.length && <div className="card small muted">No lift scheduled on {prettyDay(day)}.</div>}
      {rows.length > 0 && (
        <div className="card scroll-x" style={{ padding: 6 }}>
          <table className="table">
            <thead><tr><th>Athlete</th><th>Lift</th><th>Sets logged</th></tr></thead>
            <tbody>
              {rows.map(({ p, s, mine, total, logged }) => (
                <Fragment key={p.id}>
                  <tr key={p.id} className="click" onClick={() => setOpen(o => (o === p.id ? null : p.id))}>
                    <td style={{ fontWeight: 600 }}>{fullName(p)}</td>
                    <td className="small">{s!.block.name} · Wk {s!.week} · {s!.day!.label}</td>
                    <td>
                      <span className="chip" style={logged >= total && total ? { background: '#14241A', color: '#A9DDB5' } : logged ? { background: 'var(--gold-soft)', color: 'var(--gold)' } : undefined}>
                        {logged}/{total}
                      </span>
                    </td>
                  </tr>
                  {open === p.id && (
                    <tr key={p.id + '-d'}><td colSpan={3} style={{ background: '#151813' }}>
                      {s!.day!.exercises.map(e => {
                        const ls = mine.filter(l => l.block_exercise_id === e.id).sort((a, b) => a.set_number - b.set_number);
                        const vals = ls.map(setText).filter(v => v !== '');
                        return (
                          <div key={e.id} className="row small" style={{ padding: '4px 0' }}>
                            <span><b style={{ color: 'var(--gold)' }}>{e.slot}</b> {exName(e)} <span className="muted">· {rxText(e, s!.week)}</span>{ls.some(l => l.used_rehab) ? <span className="chip gold" style={{ marginLeft: 6 }}>Rehab</span> : null}</span>
                            <span style={{ fontWeight: 600 }}>{vals.length ? vals.join(', ') : <span className="muted">–</span>}</span>
                          </div>
                        );
                      })}
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

const nextMonday = () => { const t = isoDay(); const wd = isoWeekday(t); return addDays(t, wd === 1 ? 0 : 8 - wd); };

type Side = 'team' | 'pro';
/** A block is a pro/individual block when everyone on it is a pro, or (nobody on it yet) its name starts with "Pro". */
function sideOf(block: LiftBlock, assignments: Assignment[], people: Person[]): Side {
  const on = assignments.filter(a => a.block_id === block.id).map(a => people.find(p => p.id === a.person_id));
  if (on.length) return on.every(p => p?.is_individual_pro) ? 'pro' : 'team';
  return /^pro\b/i.test(block.name) ? 'pro' : 'team';
}

function Blocks({ me, data, blocks, assignments, onChanged }: {
  me: Person; data: RosterData; blocks: LiftBlock[]; assignments: Assignment[]; onChanged: () => void;
}) {
  const sides = useMemo(() => new Map(blocks.map(b => [b.id, sideOf(b, assignments, data.people)])), [blocks, assignments, data.people]);
  const [side, setSide] = useState<Side>('team');
  const shown = blocks.filter(b => sides.get(b.id) === side && !b.archived && !b.is_template);
  const archivedHere = blocks.filter(b => sides.get(b.id) === side && b.archived && !b.is_template);
  const templates = blocks.filter(b => b.is_template && !b.archived);
  const [options, setOptions] = useState(false);
  const [creating, setCreating] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);   // just created: show it whichever side it lands on
  const [blockId, setBlockId] = useState(blocks.find(b => sides.get(b.id) === 'team')?.id ?? blocks[0]?.id ?? '');
  const block = blocks.find(b => b.id === blockId);
  const [layout, setLayout] = useState<'board' | 'day'>('board');
  const [week, setWeek] = useState(1);
  const [assigning, setAssigning] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [sure, setSure] = useState<string | null>(null);
  const assigned = useMemo(() => block ? assignments.filter(a => a.block_id === block.id) : [], [assignments, block]);
  const starts = [...new Set(assigned.map(a => a.start_date))].sort();
  const onBlock = new Set(assigned.map(a => a.person_id)).size;

  const pickSide = (s: Side) => {
    setSide(s);
    if (sides.get(blockId) !== s) setBlockId(blocks.find(b => sides.get(b.id) === s)?.id ?? '');
    setWeek(1); setMsg(null);
  };
  const count = (s: Side) => blocks.filter(b => sides.get(b.id) === s && !b.archived && !b.is_template).length;
  const visible = (b: LiftBlock | undefined): b is LiftBlock => !!b && (sides.get(b.id) === side || !!b.is_template || b.id === fresh);

  return (
    <>
      <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="lift-seg" role="tablist">
          <button role="tab" aria-selected={side === 'team'} className={side === 'team' ? 'on' : ''} onClick={() => pickSide('team')}>WSU Athletes <span>· {count('team')}</span></button>
          <button role="tab" aria-selected={side === 'pro'} className={side === 'pro' ? 'on' : ''} onClick={() => pickSide('pro')}>Professional / Individuals <span>· {count('pro')}</span></button>
        </div>
        {(shown.length > 0 || archivedHere.length > 0) && (
          <select className="input" style={{ width: 'auto', minWidth: 200, height: 44, fontWeight: 700 }} aria-label="Lift block" value={visible(block) ? block.id : ''}
            onChange={e => { setBlockId(e.target.value); setWeek(1); setMsg(null); setOptions(false); }}>
            {!visible(block) && <option value="">Pick a block…</option>}
            {shown.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            {fresh && block?.id === fresh && !shown.includes(block) && !block.is_template && <option value={block.id}>{block.name}</option>}
            {templates.length > 0 && <optgroup label="Templates">{templates.map(b => <option key={b.id} value={b.id}>📋 {b.name}</option>)}</optgroup>}
            {archivedHere.length > 0 && <optgroup label="Archived">{archivedHere.map(b => <option key={b.id} value={b.id}>{b.name} (archived)</option>)}</optgroup>}
          </select>
        )}
        {me.coach_can_edit && <button className="btn ghost small" onClick={() => { setCreating(c => !c); setOptions(false); }}>{creating ? 'Close' : '+ New block'}</button>}
        {visible(block) && (
          <>
            <button className="btn ghost small" onClick={() => setPrinting(true)}>Print / PDF</button>
            {me.coach_can_edit && <button className={`btn ghost small ${options ? 'on' : ''}`} onClick={() => setOptions(o => !o)}>{options ? 'Close options' : 'Block options ⋯'}</button>}
            {me.coach_can_edit && !block.is_template && <button className="btn" style={{ marginLeft: 'auto' }} onClick={() => { setMsg(null); setAssigning(true); }}>Assign athletes…</button>}
          </>
        )}
      </div>
      {!shown.length && !visible(block) && <div className="card small muted">{side === 'pro' ? 'No professional / individual blocks yet. A block shows here once everyone on it is a pro, or when its name starts with "Pro".' : 'No WSU blocks yet.'}</div>}
      {creating && <NewBlock blocks={blocks} templates={templates} side={side} onDone={(id, t) => {
        setCreating(false); setFresh(id); setBlockId(id); setMsg(t); setWeek(1); onChanged();
      }} />}
      {visible(block) && (
        <>
          {block.is_template && <div className="msg info">📋 <b>Template.</b> Edit it like any block. It's never assigned: tap “+ New block” → From a template to start a real block from it.</div>}
          {options && <BlockOptions block={block} onBlock={onBlock} onDone={(t, gone) => {
            setOptions(false); setMsg(t);
            if (gone) setBlockId(shown.find(b => b.id !== block.id)?.id ?? '');
            onChanged();
          }} />}
          {block.archived && <div className="msg info">This block is archived: it's hidden from the list and nobody is on it. Open Block options ⋯ to restore it.</div>}
          {printing && <PrintBlock block={block} startDate={starts[0]} onClose={() => setPrinting(false)} />}
          {block.notes && <div className="small muted">{block.notes}</div>}
          {me.coach_can_edit && (
            <div className="shared-banner">
              <b>Editing {block.name}</b> · changes here show up for {onBlock ? `all ${onBlock} athlete${onBlock === 1 ? '' : 's'} on this block` : 'everyone you assign to it'}.
              To change one player only, open his roster card → Lift block → Make his own copy.
            </div>
          )}
          {msg && <div className="msg info">{msg}</div>}
          <div className="chips">
            <button className={`toggle ${layout === 'board' ? 'on' : ''}`} onClick={() => setLayout('board')}>All lifts · all weeks</button>
            <button className={`toggle ${layout === 'day' ? 'on' : ''}`} onClick={() => setLayout('day')}>One day at a time</button>
          </div>
          {layout === 'board'
            ? <BlockBoard me={me} block={block} onChanged={onChanged} />
            : <>
                <div className="chips">
                  {Array.from({ length: block.weeks }, (_, i) => i + 1).map(w => <button key={w} className={`toggle ${w === week ? 'on' : ''}`} onClick={() => setWeek(w)}>Week {w}</button>)}
                </div>
                <BlockPlanner me={me} block={block} week={week} onChanged={onChanged} />
              </>}

          {!block.is_template && <>
          <div className="section-title">Who's on {block.name}</div>
          <div className="card">
            {!starts.length && <span className="small muted">Nobody yet.{me.coach_can_edit && ' Tap “Assign athletes…” at the top.'}</span>}
            {starts.map(st => {
              const here = assigned.filter(a => a.start_date === st);
              const few = here.length <= 5;
              return (
                <div key={st} className="start-row">
                  <span className="small"><b>{here.length} athlete{here.length === 1 ? '' : 's'}</b> starting {prettyDay(st)}</span>
                  {few && here.map(a => {
                    const p = data.people.find(x => x.id === a.person_id);
                    return (
                      <span key={a.id} className="start-chip">
                        {p ? fullName(p) : 'Athlete'}
                        {me.coach_can_edit && <button aria-label={`Remove ${p ? fullName(p) : 'athlete'}'s ${prettyDay(st)} start`}
                          onClick={async () => { if (sure !== a.id) { setSure(a.id); return; } await api.endAssignment(a.id); setSure(null); onChanged(); }}>
                          {sure === a.id ? 'Remove?' : '✕'}</button>}
                      </span>
                    );
                  })}
                </div>
              );
            })}
          </div>
          </>}
          {assigning && <AssignSheet data={data} block={block} blocks={blocks} assignments={assignments} side={side}
            onClose={() => setAssigning(false)} onDone={t => { setAssigning(false); setMsg(t); onChanged(); }} />}
        </>
      )}
    </>
  );
}

/** Start a new block: blank, from a template, or as a copy of another block. */
function NewBlock({ blocks, templates, side, onDone }: { blocks: LiftBlock[]; templates: LiftBlock[]; side: Side; onDone: (id: string, msg: string) => void }) {
  const [from, setFrom] = useState<'blank' | 'template' | 'copy'>(templates.length ? 'template' : 'blank');
  const [src, setSrc] = useState('');
  const [name, setName] = useState(side === 'pro' ? 'Pro Block ' : '');
  const [weeks, setWeeks] = useState(4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pool = from === 'template' ? templates : blocks.filter(b => !b.is_template && !b.archived);
  const ok = name.trim() && (from === 'blank' || pool.some(b => b.id === src));
  const go = async () => {
    setBusy(true); setError(null);
    try {
      const id = from === 'blank' ? await api.createBlock(name, weeks) : await api.copyBlock(src, name.trim());
      onDone(id, from === 'blank' ? `${name.trim()} created. Tap “+ Add a lift day” to start building.` : `${name.trim()} created from ${pool.find(b => b.id === src)?.name}. Edit anything, then Assign athletes.`);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return (
    <div className="card" style={{ borderColor: 'var(--line2)' }}>
      <b>New block</b>
      <div className="chips">
        <button className={`toggle ${from === 'template' ? 'on' : ''}`} disabled={!templates.length} onClick={() => { setFrom('template'); setSrc(''); }}>From a template{templates.length ? '' : ' (none yet)'}</button>
        <button className={`toggle ${from === 'copy' ? 'on' : ''}`} onClick={() => { setFrom('copy'); setSrc(''); }}>Copy of a block</button>
        <button className={`toggle ${from === 'blank' ? 'on' : ''}`} onClick={() => setFrom('blank')}>Blank</button>
      </div>
      {from !== 'blank' && (
        <select className="input" aria-label="Start from" value={src} onChange={e => setSrc(e.target.value)}>
          <option value="">{from === 'template' ? 'Pick a template…' : 'Pick a block to copy…'}</option>
          {pool.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 110px', gap: 8 }}>
        <label className="field">Name<input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="Winter Block 3" /></label>
        {from === 'blank' && <label className="field">Weeks<input className="input" type="number" min={1} max={12} value={weeks} onChange={e => setWeeks(Math.max(1, Math.min(12, Number(e.target.value) || 4)))} /></label>}
      </div>
      <ErrorMsg error={error} />
      <button className="btn" style={{ alignSelf: 'flex-start' }} disabled={!ok || busy} onClick={go}>{busy ? 'Creating…' : 'Create block'}</button>
      <span className="small muted">Nobody is put on it until you tap Assign athletes.</span>
    </div>
  );
}

/** Rename, archive / restore, or delete a block. */
function BlockOptions({ block, onBlock, onDone }: { block: LiftBlock; onBlock: number; onDone: (msg: string, gone?: boolean) => void }) {
  const [name, setName] = useState(block.name);
  const [armed, setArmed] = useState<'archive' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canArchive, setCanArchive] = useState(false);
  const run = async (f: () => Promise<void>, msg: string, gone?: boolean) => {
    setBusy(true); setError(null);
    try { await f(); onDone(msg, gone); }
    catch (e) { setError((e as Error).message); setArmed(null); if (/Archive it instead/.test((e as Error).message)) setCanArchive(true); }
    setBusy(false);
  };
  return (
    <div className="card" style={{ borderColor: 'var(--line2)' }}>
      <b>Block options · {block.name}</b>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input className="input" style={{ flex: 1, minWidth: 200 }} aria-label="Block name" value={name} onChange={e => setName(e.target.value)} />
        <button className="btn ghost" disabled={busy || !name.trim() || name.trim() === block.name} onClick={() => run(() => api.updateBlock(block.id, { name: name.trim() }), `Renamed to ${name.trim()}.`)}>Rename</button>
      </div>
      {!block.is_template && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <button className="btn ghost" style={{ alignSelf: 'flex-start' }} disabled={busy}
            onClick={() => run(async () => { await api.copyBlock(block.id, `${block.name.replace(/\s*\(template\)$/i, '')} (template)`, { template: true }); }, `Saved a template copy of ${block.name}. Find it under Templates in the block list.`)}>Save as template</button>
          <span className="small muted">Saves a copy (days, exercises, prep, all weeks) you can start future blocks from. This block stays as it is.</span>
        </div>
      )}
      {block.archived ? (
        <button className="btn ghost" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => run(() => api.updateBlock(block.id, { archived: false }), `${block.name} restored. Assign athletes again if you need them on it.`)}>Restore block</button>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <button className="btn ghost" style={{ alignSelf: 'flex-start', ...(canArchive ? { borderColor: 'var(--gold)', color: 'var(--gold)' } : {}) }} disabled={busy}
            onClick={() => { if (armed !== 'archive') { setArmed('archive'); return; } run(() => api.updateBlock(block.id, { archived: true }), `${block.name} archived.`, true); }}>
            {armed === 'archive' ? `Tap again to archive${onBlock ? ` (takes ${onBlock} athlete${onBlock === 1 ? '' : 's'} off it)` : ''}` : 'Archive block'}
          </button>
          <span className="small muted">Archive hides it from your list and takes everyone off it, but keeps every set athletes logged. You can restore it anytime.</span>
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <button className="btn ghost" style={{ alignSelf: 'flex-start', color: 'var(--red)', borderColor: armed === 'delete' ? 'var(--red)' : undefined }} disabled={busy}
          onClick={() => { if (armed !== 'delete') { setArmed('delete'); return; } run(() => api.deleteBlock(block.id), `${block.name} deleted.`, true); }}>
          {armed === 'delete' ? `Tap again to delete ${block.name} for good` : 'Delete block'}
        </button>
        <span className="small muted">Delete removes the block, its days and exercises{onBlock ? `, and takes ${onBlock} athlete${onBlock === 1 ? '' : 's'} off it` : ''}. It only works if nobody has logged a set on it yet.</span>
      </div>
      <ErrorMsg error={error} />
    </div>
  );
}

/** Assign a block in three steps: start date → who → check it. */
function AssignSheet({ data, block, blocks, assignments, side, onClose, onDone }: {
  data: RosterData; block: LiftBlock; blocks: LiftBlock[]; assignments: Assignment[]; side: Side;
  onClose: () => void; onDone: (msg: string) => void;
}) {
  const assigned = assignments.filter(a => a.block_id === block.id);
  const already = new Set(assigned.map(a => a.person_id));
  // default to the block's main start date (so one more athlete joins the team's week), else next Monday
  const counts = new Map<string, number>(); for (const a of assigned) counts.set(a.start_date, (counts.get(a.start_date) ?? 0) + 1);
  const mainStart = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const first = mainStart && mainStart >= addDays(isoDay(), -60) ? mainStart : nextMonday();
  const [start, setStart] = useState(first);
  const mondays = [...new Set([...(mainStart && mainStart >= addDays(isoDay(), -60) ? [mainStart] : []), ...Array.from({ length: 6 }, (_, i) => addDays(nextMonday(), 7 * i))])].sort();
  const [sel, setSel] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const athletes = data.people.filter(p => p.active && !p.is_coach);
  const pros = athletes.filter(p => p.is_individual_pro);
  const team = athletes.filter(p => !p.is_individual_pro);
  const inGroup = (gid: string) => data.members.filter(m => m.group_id === gid).map(m => m.person_id);
  const pick = (ids: string[]) => setSel(s => { const all = ids.every(i => s.includes(i)); return all ? s.filter(x => !ids.includes(x)) : [...new Set([...s, ...ids])]; });
  const chip = (p: Person) => (
    <button key={p.id} className={`toggle ${sel.includes(p.id) ? 'on' : ''}`} style={{ height: 32 }} onClick={() => pick([p.id])}>
      {sel.includes(p.id) ? '✓ ' : ''}{fullName(p)}{already.has(p.id) ? ' (on it)' : ''}
    </button>
  );

  const end = addDays(start, block.weeks * 7 - 1);
  const isMonday = isoWeekday(start) === 1;
  const fresh = sel.filter(id => !already.has(id));
  const skipped = sel.filter(id => already.has(id));
  const name = (id: string) => { const p = data.people.find(x => x.id === id); return p ? fullName(p) : 'Athlete'; };
  // anyone still on another block during these weeks
  const overlaps = fresh.flatMap(id => assignments.filter(a => a.person_id === id && a.block_id !== block.id).flatMap(a => {
    const b = blocks.find(x => x.id === a.block_id); if (!b) return [];
    const bEnd = addDays(a.start_date, b.weeks * 7 - 1);
    return a.start_date <= end && bEnd >= start ? [{ id, b, bEnd }] : [];
  }));

  const go = async () => {
    setBusy(true); setError(null);
    try {
      const n = await api.assignBlock(block.id, fresh, start);
      onDone(`${block.name}: ${n} athlete${n === 1 ? '' : 's'} start${n === 1 ? 's' : ''} ${prettyDay(start)}.${skipped.length ? ` ${skipped.length} already on it (skipped).` : ''}`);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  const proSection = pros.length > 0 && (
    <><div className="small muted" style={{ fontWeight: 700 }}>PROFESSIONAL / INDIVIDUALS</div><div className="chips">{pros.map(chip)}</div></>
  );
  const teamSection = (
    <>
      <div className="small muted" style={{ fontWeight: 700 }}>WSU ATHLETES</div>
      <div className="chips">
        <button className="toggle" onClick={() => pick(team.map(p => p.id))}>Everyone</button>
        <button className="toggle" onClick={() => pick(team.filter(p => p.is_pitcher).map(p => p.id))}>All pitchers</button>
        <button className="toggle" onClick={() => pick(team.filter(p => p.is_position_player).map(p => p.id))}>All position players</button>
        {data.groups.map(g => <button key={g.id} className="toggle" onClick={() => pick(inGroup(g.id))}>{g.name}</button>)}
        {sel.length > 0 && <button className="toggle" onClick={() => setSel([])}>Clear</button>}
      </div>
      <div className="chips">{team.map(chip)}</div>
    </>
  );

  return (
    <div className="board-sheet-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="board-sheet card" role="dialog" aria-modal="true" style={{ maxWidth: 720 }}>
        <div className="row">
          <div><div className="small muted">ASSIGN</div><b style={{ fontSize: 20 }}>{block.name}</b></div>
          <button className="btn ghost small" style={{ marginLeft: 'auto' }} aria-label="Close" onClick={onClose}>✕</button>
        </div>
        <div className="assign-steps">
          <div className="assign-step"><span className="assign-step-num">1</span><div className="assign-step-body">
            <h4>When does it start?</h4>
            <div className="chips">
              {mondays.map(m => <button key={m} className={`toggle ${m === start ? 'on' : ''}`} onClick={() => setStart(m)}>{prettyDay(m)}{m === mainStart ? ' · team' : ''}</button>)}
            </div>
            <label className="field" style={{ maxWidth: 220 }}>Or another Monday<input className="input" type="date" value={start} onChange={e => setStart(e.target.value)} /></label>
            <span className="small" style={{ color: isMonday ? 'var(--muted)' : 'var(--red)' }}>
              {isMonday ? `${block.weeks} weeks · ${prettyDay(start)} → ${prettyDay(end)}` : 'Week 1 has to start on a Monday.'}
            </span>
          </div></div>

          <div className="assign-step"><span className="assign-step-num">2</span><div className="assign-step-body">
            <h4>Who gets it?</h4>
            {side === 'pro' ? <>{proSection}{teamSection}</> : <>{teamSection}{proSection}</>}
          </div></div>

          <div className="assign-step"><span className="assign-step-num">3</span><div className="assign-step-body">
            <h4>Check it</h4>
            <div className="board-prep" style={{ cursor: 'default', fontSize: 14 }}>
              {!fresh.length
                ? (skipped.length ? `Everyone you picked is already on ${block.name}.` : 'Pick at least one athlete.')
                : <><b>{fresh.length <= 3 ? fresh.map(name).join(', ') : `${fresh.length} athletes`}</b> start{fresh.length === 1 ? 's' : ''} <b>{block.name}</b> on <b>{prettyDay(start)}</b>.</>}
              {skipped.length > 0 && fresh.length > 0 && <><br />{skipped.length} already on it will be skipped ({skipped.map(name).join(', ')}).</>}
              {overlaps.map((o, i) => <div key={i} style={{ color: 'var(--gold)' }}>Heads up: {name(o.id)} is still on {o.b.name} until {prettyDay(o.bEnd)}.</div>)}
              {fresh.length > 0 && !overlaps.length && <><br /><span className="muted">No overlap with other blocks.</span></>}
            </div>
            <ErrorMsg error={error} />
            <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn ghost" onClick={onClose}>Cancel</button>
              <button className="btn" disabled={!fresh.length || !isMonday || busy} onClick={go}>
                {busy ? 'Saving…' : `Prescribe to ${fresh.length} athlete${fresh.length === 1 ? '' : 's'}`}
              </button>
            </div>
          </div></div>
        </div>
      </div>
    </div>
  );
}

/** Rehab switches for one athlete, used in the coach's player view. */
export function RehabPanel({ me, person }: { me: Person; person: Person }) {
  const [blocks, setBlocks] = useState<LiftBlock[] | null>(null);
  const [assign, setAssign] = useState<Assignment[]>([]);
  const [on, setOn] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    Promise.all([api.listBlocks(), api.assignmentsFor(person.id), api.rehabSwitches(person.id)])
      .then(([b, a, r]) => { setBlocks(b); setAssign(a); setOn(r.map(x => x.block_exercise_id)); }).catch(() => setBlocks([]));
  }, [person.id]);
  if (!blocks) return null;
  // current or next block for this athlete
  const today = isoDay();
  const current = scheduleFor(today, assign, blocks)?.block
    ?? blocks.find(b => assign.some(a => a.block_id === b.id && a.start_date >= today));
  if (!current) return null;
  const withRehab = current.days.flatMap(d => d.exercises.filter(e => e.rehab).map(e => ({ d, e })));
  if (!withRehab.length) return null;
  const toggle = async (id: string) => {
    setBusy(id);
    const isOn = on.includes(id);
    try { await api.setRehab(person.id, id, !isOn); setOn(o => isOn ? o.filter(x => x !== id) : [...o, id]); } catch { /* ignore */ }
    setBusy(null);
  };
  return (
    <div className="card" style={{ gap: 8 }}>
      <h2>Rehab options · {current.name}</h2>
      <span className="small muted">Switch an exercise to its rehab option for this athlete only.</span>
      {withRehab.map(({ d, e }) => (
        <div key={e.id} className="row small" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
          <span><b>{WEEKDAY_LONG[d.weekday].slice(0, 3)} {e.slot}</b> {exName(e)}<div className="muted">Rehab = {rehabName(e)}{rehabVideo(e) && <> · <a href={rehabVideo(e)!} target="_blank" rel="noreferrer">video ↗</a></>}</div></span>
          <button className={`toggle ${on.includes(e.id) ? 'on' : ''}`} disabled={!me.coach_can_edit || busy === e.id} onClick={() => toggle(e.id)}>
            {on.includes(e.id) ? 'Rehab on' : 'Off'}
          </button>
        </div>
      ))}
    </div>
  );
}
