import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { addDays, isoDay, prettyDay } from '../lib/dates';
import {
  ADDON_COLOR, ADDON_OPTIONS, rehabName, rehabVideo, ALT_OPTIONS, amountMode, type AddonOption, dateFor, groupBlocks, pairing, exName, exVideo, isoWeekday, prescription, rxText, scheduleFor, setHasValue, setText, WEEKDAY_SHORT,
  type AltOption, type Assignment, type BlockDay, type BlockExercise, type LiftBlock, type RehabSwitch, type Scheduled, type SetLog,
} from '../lib/lifts';
import type { Person } from '../lib/types';
import { ErrorMsg } from '../ui/common';
import { PrepList } from '../ui/Prep';
import { PrintBlock } from '../ui/PrintBlock';
import { fullName, type SwapRequest } from '../lib/types';
import { SwapAsk } from '../ui/Swaps';

interface Loaded {
  blocks: LiftBlock[];
  assignments: Assignment[];
  rehab: RehabSwitch[];
  logs: SetLog[];          // last ~60 days, newest value per set
  swaps: SwapRequest[];
}

/** Athletes can log (or fix) any lift from the last 8 days (Monday → the next Tuesday). */
const LOG_BACK_DAYS = 8;
const canLogOn = (date: string) => date >= addDays(isoDay(), -LOG_BACK_DAYS) && date <= addDays(isoDay(), 1);

/** The lift part of the athlete's Today screen: Lift Prep, sprints, and The Meatshack. */
export function LiftToday({ me }: { me: Person }) {
  const today = isoDay();
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);   // block_day id the athlete tapped
  const [printing, setPrinting] = useState(false);
  const [lastWeek, setLastWeek] = useState(false);       // looking back at last week's lifts

  const load = () => Promise.all([
    api.listBlocks(), api.assignmentsFor(me.id), api.rehabSwitches(me.id),
    api.setLogs({ personId: me.id, from: addDays(today, -60), to: addDays(today, 1) }),
    api.swapRequests({ personId: me.id }).catch(() => [] as SwapRequest[]),
  ]).then(([blocks, assignments, rehab, logs, swaps]) => setData({ blocks, assignments, rehab, logs, swaps }))
    .catch(e => setError(e.message));
  useEffect(() => { load(); }, [me.id]);

  const viewDate = lastWeek ? addDays(today, -7) : today;
  const sched: Scheduled | null = useMemo(() => data ? scheduleFor(viewDate, data.assignments, data.blocks) : null, [data, viewDate]);

  if (error) return <ErrorMsg error={error} />;
  if (!data) return null;
  const weekToggle = (
    <button className="toggle" style={{ height: 30 }} onClick={() => { setLastWeek(w => !w); setPicked(null); }}>
      {lastWeek ? 'This week ▸' : '◂ Last week'}
    </button>
  );
  if (!sched) {
    return <div className="card"><h2>The Meatshack</h2><div className="small muted">No lift block assigned for {lastWeek ? 'last' : 'this'} week{lastWeek ? '' : ' yet'}.</div><div>{weekToggle}</div></div>;
  }

  const { block, week, assignment } = sched;
  const day = (picked && block.days.find(d => d.id === picked)) || sched.day;
  const dayDate = day ? dateFor(assignment.start_date, block, week, day.weekday) : today;

  return (
    <>
      <div className="chips" style={{ alignItems: 'center' }}>
        {weekToggle}
        <span className="small muted" style={{ marginRight: 4 }}>{block.name} · Week {week}{lastWeek ? ' (last week)' : ''}</span>
        <button className="toggle" style={{ height: 30, marginLeft: 'auto' }} onClick={() => setPrinting(true)}>Print / PDF</button>
        {block.days.map(d => {
          const dt = dateFor(assignment.start_date, block, week, d.weekday);
          const on = day?.id === d.id;
          return (
            <button key={d.id} className={`toggle ${on ? 'on' : ''}`} style={{ height: 30 }} onClick={() => setPicked(d.id)}>
              {WEEKDAY_SHORT[isoWeekday(dt)]}{dt === today ? ' · today' : ''}
            </button>
          );
        })}
      </div>
      {printing && <PrintBlock block={block} athlete={fullName(me)} startDate={assignment.start_date}
        logs={data.logs.filter(l => block.days.some(d => d.exercises.some(e => e.id === l.block_exercise_id)))} onClose={() => setPrinting(false)} />}
      {!day ? (
        <div className="card"><h2>Rest day</h2><div className="small muted">No lift scheduled today. Tap a day above to look ahead.</div></div>
      ) : (
        <>
          <MeatshackCard me={me} day={day} week={week} date={dayDate} data={data} onLogged={l => setData(d => d && { ...d, logs: [l, ...d.logs] })}
            onSwap={() => api.swapRequests({ personId: me.id }).then(swaps => setData(d => d && { ...d, swaps })).catch(() => {})} />
        </>
      )}
    </>
  );
}

function MeatshackCard({ me, day, week, date, data, onLogged, onSwap }: {
  me: Person; day: BlockDay; week: number; date: string; data: Loaded; onLogged: (l: SetLog) => void; onSwap: () => void;
}) {
  const [open, setOpen] = useState<string | null>('prep');
  useEffect(() => { setOpen('prep'); }, [day.id]);
  const todays = data.logs.filter(l => l.log_date === date);
  const loggable = canLogOn(date);

  const blocks = groupBlocks(day.exercises.filter(e => prescription(e, week)));
  const row = (e: BlockExercise) => (
    <ExerciseRow key={e.id} me={me} e={e} week={week} date={date} loggable={loggable}
      open={open === e.id} onToggle={() => setOpen(o => (o === e.id ? null : e.id))}
      logs={todays.filter(l => l.block_exercise_id === e.id)}
      history={data.logs.filter(l => l.log_date < date && (l.block_exercise_id === e.id || l.exercise_name === exName(e)))}
      rehabOn={data.rehab.some(r => r.block_exercise_id === e.id)}
      swaps={data.swaps.filter(r => r.block_exercise_id === e.id && r.created_at >= addDays(isoDay(), -14))} onSwap={onSwap}
      onLogged={onLogged} />
  );

  return (
    <>
      <div className="card" style={{ gap: 8 }}>
        <div className="row">
          <h2>The Meatshack</h2>
          {(() => {
            const total = day.exercises.reduce((n, e) => n + (prescription(e, week) ? (e.log_type === 'done' && amountMode(prescription(e, week)!.reps) == null ? 1 : prescription(e, week)!.sets) : 0), 0);
            const done = new Set(todays.filter(setHasValue).map(l => `${l.block_exercise_id}|${l.set_number}`)).size;
            return total > 0 && done >= total ? <span className="pill-green">✓ Done</span> : <span className="small muted">{total ? `${done} / ${total} sets` : ''}</span>;
          })()}
        </div>
        <span className="small muted">{day.label} · {prettyDay(date)}</span>
        {day.notes && <div className="coach-note">{day.notes}</div>}
        {!loggable && <div className="small muted">{date > isoDay() ? `Logging opens on ${prettyDay(date)}.` : `Too far back to log. Lifts from the last ${LOG_BACK_DAYS} days can be filled in.`}</div>}
      </div>

      <div className="lift-block">
        <div className="lift-block-body">
          <button className="lift-block-head as-button" onClick={() => setOpen(o => (o === 'prep' ? null : 'prep'))} aria-expanded={open === 'prep'}>
            <span>LP · LIFTING PREP{day.prep?.name ? ` · ${day.prep.name.toUpperCase()}` : ''}</span>
            <span className="muted">{open === 'prep' ? '▾' : '▸'}</span>
          </button>
          {open === 'prep' && <div style={{ paddingBottom: 12, fontSize: 16 }}><PrepList day={day} week={week} /></div>}
        </div>
      </div>

      {day.warmup && <div className="small muted" style={{ padding: '0 4px' }}>{day.warmup}</div>}

      {blocks.map(b => (
        <div key={b.letter} className="lift-block">
          {b.items.length > 1 && <div className="lift-block-bar" aria-hidden="true" />}
          <div className="lift-block-body">
            <span className="lift-block-head">{b.letter} · {pairing(b.items.length).toUpperCase()}</span>
            {b.items.map(row)}
          </div>
        </div>
      ))}
    </>
  );
}

function ExerciseRow({ me, e, week, date, loggable, open, onToggle, logs, history, rehabOn, swaps, onSwap, onLogged }: {
  me: Person; e: BlockExercise; week: number; date: string; loggable: boolean; open: boolean; onToggle: () => void;
  logs: SetLog[]; history: SetLog[]; rehabOn: boolean; swaps: SwapRequest[]; onSwap: () => void; onLogged: (l: SetLog) => void;
}) {
  const rx = prescription(e, week);
  const sets = rx?.sets ?? 0;
  // logs are newest first: keep the newest record for each set
  const bySet = new Map([...logs].reverse().map(l => [l.set_number, l]));
  const mode = amountMode(rx?.reps);
  const perSet = e.log_type !== 'done' || mode != null;
  const doneCount = !perSet ? (bySet.get(1)?.done ? sets : 0) : [...bySet.values()].filter(setHasValue).length;
  const complete = sets > 0 && doneCount >= sets;

  // "Last time": most recent earlier date with values for this exercise
  const lastDate = history.find(setHasValue)?.log_date;
  const last = lastDate ? history.filter(l => l.log_date === lastDate).sort((a, b) => a.set_number - b.set_number) : [];
  const lastText = last.map(setText).filter(Boolean).join(', ');

  /** Each save is a new record; carry the set's other values forward so nothing gets wiped. */
  const save = async (set: number, patch: Partial<SetLog>) => {
    const cur = bySet.get(set);
    const row = await api.logSet({
      person_id: me.id, block_exercise_id: e.id, log_date: date, week, set_number: set,
      weight: cur?.weight ?? null, result: cur?.result ?? null, done: cur?.done ?? false, used_rehab: rehabOn,
      alt: cur?.alt ?? null, reps_done: cur?.reps_done ?? null, seconds_done: cur?.seconds_done ?? null,
      addons: cur?.addons ?? null, releaser_lb: cur?.releaser_lb ?? null,
      exercise_name: exName(e), prescribed: rxText(e, week) || null, ...patch,
    } as Omit<SetLog, 'id' | 'created_at'>);
    onLogged(row);
  };

  if (!rx) return null;
  return (
    <div className="lift-ex">
      <button onClick={onToggle} aria-expanded={open} className="lift-ex-head">
        <span className="lift-ex-slot">{e.slot}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="lift-ex-name">{exName(e)}</span>
          <span className="lift-ex-rx">{rxText(e, week)}{amountMode(rx?.reps) === 'reps' ? ' · log your reps' : amountMode(rx?.reps) === 'seconds' ? ' · log your time' : ''}{rehabOn ? ' · REHAB' : ''}</span>
        </span>
        <span className="chip" style={complete ? { background: '#14241A', color: '#A9DDB5' } : undefined}>{complete ? 'Done' : `${doneCount}/${sets}`}</span>
        <span className="muted">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 14 }}>
          {rehabOn && e.rehab && <div className="msg info"><b>Coach switched you to the rehab option:</b> {rehabName(e)}
            {rehabVideo(e) && <> · <a href={rehabVideo(e)!} target="_blank" rel="noreferrer" style={{ fontWeight: 600 }}>Watch video ↗</a></>}</div>}
          {exVideo(e) && <a href={exVideo(e)!} target="_blank" rel="noreferrer" className="small" style={{ fontWeight: 600 }}>{rehabOn && e.rehab ? `Original exercise video ↗` : 'Watch video ↗'}</a>}
          {e.cue && <div className="small muted">{e.cue}</div>}
          {rx.note && <div className="small" style={{ color: 'var(--gold)' }}>{rx.note}</div>}
          {!rehabOn && e.rehab && <div className="small muted">Rehab option: {rehabName(e)}{rehabVideo(e) && <> · <a href={rehabVideo(e)!} target="_blank" rel="noreferrer" style={{ fontWeight: 600 }}>video ↗</a></>}</div>}
          {lastText && <div className="small">Last time ({prettyDay(lastDate!, { month: 'short', day: 'numeric' })}): <b>{lastText}</b></div>}
          {!perSet ? (
            <button className={`btn ${bySet.get(1)?.done ? 'ghost' : ''}`} disabled={!loggable}
              onClick={() => save(1, { done: !bySet.get(1)?.done })}>{bySet.get(1)?.done ? '✓ Done (tap to undo)' : `Mark done · ${rx.reps}`}</button>
          ) : (
            Array.from({ length: sets }, (_, i) => i + 1).map(n => (
              <SetRow key={`${e.id}-${date}-${n}`} n={n} reps={rx.reps} type={e.log_type} label={e.result_label} mode={mode}
                saved={bySet.get(n)} disabled={!loggable} onSave={patch => save(n, patch)}
                laterSets={sets - n} onSaveLater={async patch => { for (let k = n + 1; k <= sets; k++) await save(k, patch); }} />
            ))
          )}
          <SwapAsk exerciseId={e.id} exerciseName={exName(e)} date={date} mine={swaps} onSent={onSwap} />
        </div>
      )}
    </div>
  );
}

const sameVal = (a: string, b: string) => a.trim() === b.trim();

/**
 * One set: weight (or result), an "Alternative" dropdown that swaps the weight for a band or
 * bodyweight on just this set, and a reps / seconds box when the prescription is AMRAP / ALAP.
 */
function SetRow({ n, reps, type, label, mode, saved, disabled, onSave, laterSets, onSaveLater }: {
  n: number; reps: string; type: 'weight' | 'result' | 'done'; label: string | null; mode: 'reps' | 'seconds' | null;
  saved?: SetLog; disabled: boolean; onSave: (patch: Partial<SetLog>) => Promise<void>;
  laterSets: number; onSaveLater: (patch: Partial<SetLog>) => Promise<void>;
}) {
  const savedMain = type === 'weight' ? (saved?.weight != null ? String(saved.weight) : '') : (saved?.result ?? '');
  const savedAmt = mode === 'reps' ? (saved?.reps_done != null ? String(saved.reps_done) : '') : mode === 'seconds' ? (saved?.seconds_done != null ? String(saved.seconds_done) : '') : '';
  const alt = saved?.alt ?? '';
  const [main, setMain] = useState(savedMain);
  const [amt, setAmt] = useState(savedAmt);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>(saved && setHasValue(saved) ? 'saved' : 'idle');
  useEffect(() => { setMain(savedMain); }, [savedMain]);
  useEffect(() => { setAmt(savedAmt); }, [savedAmt]);

  const mainOk = type === 'weight' ? main === '' || (/^\d+(\.\d)?$/.test(main) && Number(main) <= 2000) : main.length <= 40;
  const amtOk = amt === '' || (/^\d+$/.test(amt) && Number(amt) <= (mode === 'seconds' ? 3600 : 500));

  const run = async (patch: Partial<SetLog>) => {
    setState('saving');
    try { await onSave(patch); setState('saved'); } catch { setState('error'); }
  };
  const commitMain = () => {
    if (!mainOk || sameVal(main, savedMain)) return;
    run(type === 'weight' ? { weight: main === '' ? null : Number(main), alt: null } : { result: main.trim() || null });
  };
  const commitAmt = () => {
    if (!amtOk || sameVal(amt, savedAmt)) return;
    const v = amt === '' ? null : Number(amt);
    run(mode === 'reps' ? { reps_done: v } : { seconds_done: v });
  };
  const pickAlt = (v: string) => run(v ? { alt: v as AltOption, weight: null } : { alt: null });

  return (
    <div className="set-row">
      <span className="set-label">Set {n}<span className="muted"> · {reps}</span></span>
      <div className="set-inputs">
        {type === 'weight' && !alt && (
          <input className="input" aria-label={`Set ${n} weight`} style={{ flex: '1 1 90px', borderColor: mainOk ? undefined : 'var(--red)' }}
            inputMode="decimal" placeholder="Weight (lb)" value={main} disabled={disabled}
            onChange={ev => { setMain(ev.target.value); setState('idle'); }} onBlur={commitMain}
            onKeyDown={ev => { if (ev.key === 'Enter') (ev.target as HTMLInputElement).blur(); }} />
        )}
        {type === 'result' && (
          <input className="input" aria-label={`Set ${n} ${label ?? 'result'}`} style={{ flex: '1 1 90px' }} placeholder={label ?? 'Result'}
            value={main} disabled={disabled} onChange={ev => { setMain(ev.target.value); setState('idle'); }} onBlur={commitMain}
            onKeyDown={ev => { if (ev.key === 'Enter') (ev.target as HTMLInputElement).blur(); }} />
        )}
        {type === 'weight' && (
          <select className={`input alt-select ${alt ? 'on' : ''}`} aria-label={`Set ${n} alternative`} value={alt} disabled={disabled}
            onChange={ev => pickAlt(ev.target.value)} style={{ flex: alt ? '1 1 150px' : '0 0 128px' }}>
            <option value="">{alt ? 'Back to weight' : 'Alternative'}</option>
            {ALT_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        )}
        {mode && (
          <input className="input" aria-label={`Set ${n} ${mode === 'reps' ? 'reps done' : 'seconds held'}`} style={{ flex: '0 0 92px', borderColor: amtOk ? undefined : 'var(--red)' }}
            inputMode="numeric" placeholder={mode === 'reps' ? 'Reps' : 'Seconds'} value={amt} disabled={disabled}
            onChange={ev => { setAmt(ev.target.value); setState('idle'); }} onBlur={commitAmt}
            onKeyDown={ev => { if (ev.key === 'Enter') (ev.target as HTMLInputElement).blur(); }} />
        )}
        <span className="set-state" style={{ color: state === 'error' ? 'var(--red)' : 'var(--green-text)' }} aria-live="polite">
          {state === 'saving' ? '…' : state === 'saved' ? '✓' : state === 'error' ? '!' : ''}
        </span>
      </div>
      {type === 'weight' && !alt && (
        <AddonPicker saved={saved} disabled={disabled} laterSets={laterSets}
          onSave={async (patch, later) => { await run(patch); if (later) await onSaveLater(patch); }} />
      )}
    </div>
  );
}

/**
 * Bands / chains / releasers on top of the weight. Just a small "+ Add-on" link until tapped,
 * so it stays out of the way for anyone not using them.
 */
function AddonPicker({ saved, disabled, laterSets, onSave }: {
  saved?: SetLog; disabled: boolean; laterSets: number;
  onSave: (patch: Partial<SetLog>, later: boolean) => Promise<void>;
}) {
  const savedList = (saved?.addons ?? []) as AddonOption[];
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<AddonOption[]>(savedList);
  const [lb, setLb] = useState(saved?.releaser_lb != null ? String(saved.releaser_lb) : '');
  const [rest, setRest] = useState(laterSets > 0);
  const [busy, setBusy] = useState(false);
  const rel = pick.includes('Weight Releasers');
  const lbOk = !rel || lb === '' || (/^\d+(\.\d)?$/.test(lb) && Number(lb) > 0 && Number(lb) <= 1000);
  const toggle = (a: AddonOption) => setPick(p => (p.includes(a) ? p.filter(x => x !== a) : [...p, a]));
  const begin = () => { setPick(savedList); setLb(saved?.releaser_lb != null ? String(saved.releaser_lb) : ''); setRest(laterSets > 0); setOpen(true); };
  const done = async () => {
    setBusy(true);
    const ordered = ADDON_OPTIONS.filter(a => pick.includes(a));
    await onSave({ addons: ordered.length ? ordered : null, releaser_lb: rel && lb ? Number(lb) : null }, rest && laterSets > 0);
    setBusy(false); setOpen(false);
  };

  if (!open) {
    return savedList.length ? (
      <button className="addon-line" disabled={disabled} onClick={begin} aria-label="Change add-ons">
        {savedList.map(a => <span key={a} className="addon-pill" style={{ '--c': ADDON_COLOR[a] } as React.CSSProperties}>+ {a === 'Weight Releasers' && saved?.releaser_lb ? `Releasers ${saved.releaser_lb} lb` : a}</span>)}
        <span className="addon-edit">edit</span>
      </button>
    ) : (
      <button className="addon-add" disabled={disabled} onClick={begin}>+ Add-on</button>
    );
  }
  return (
    <div className="addon-box">
      <span className="addon-title">On top of the weight (pick any)</span>
      <div className="chips">
        {ADDON_OPTIONS.map(a => (
          <button key={a} className={`addon-chip ${pick.includes(a) ? 'on' : ''}`} style={{ '--c': ADDON_COLOR[a] } as React.CSSProperties} onClick={() => toggle(a)}>
            {pick.includes(a) ? '✓ ' : ''}{a}
          </button>
        ))}
      </div>
      {rel && (
        <label className="field" style={{ maxWidth: 200 }}>Weight on the releasers (lb)
          <input className="input" inputMode="decimal" value={lb} onChange={e => setLb(e.target.value)} placeholder="e.g. 50" style={{ borderColor: lbOk ? undefined : 'var(--red)' }} />
        </label>
      )}
      {laterSets > 0 && (
        <label className="small" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="checkbox" checked={rest} onChange={e => setRest(e.target.checked)} /> Same for the rest of my sets
        </label>
      )}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn small" disabled={busy || !lbOk} onClick={done}>{busy ? 'Saving…' : 'Done'}</button>
        <button className="btn ghost small" onClick={() => setOpen(false)}>Cancel</button>
        {savedList.length > 0 && <button className="btn ghost small" style={{ marginLeft: 'auto' }} onClick={() => { setPick([]); }}>Clear</button>}
      </div>
    </div>
  );
}
