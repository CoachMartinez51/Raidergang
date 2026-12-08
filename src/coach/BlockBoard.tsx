import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { exName, WEEKDAY_LONG, type BlockDay, type BlockExercise, type LiftBlock, type WeekRx } from '../lib/lifts';
import { pickable, type Exercise, type Person } from '../lib/types';
import { ErrorMsg } from '../ui/common';
import { RehabPicker, useRehabMatch } from './RehabPicker';
import { PrepEditor } from '../ui/Prep';

/** "3 × 6 ea", "1 × Until Comfort", or "—" when the exercise is off that week. */
const doseText = (w: WeekRx | null | undefined) => (w && w.sets > 0 ? `${w.sets}×${w.reps}` : '—');
const sameAll = (vals: string[]) => vals.every(v => v === vals[0]);
const focusLabel = (d: BlockDay) => d.focus === 'lower' ? 'Lower' : d.focus === 'upper' ? 'Upper' : 'Other';
const slotCmp = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
const nextSlot = (d: BlockDay | undefined) => {
  const last = d?.exercises.map(e => e.slot).sort(slotCmp).at(-1) ?? '';
  const m = last.match(/^([A-Z])(\d+)$/);
  return m ? `${m[1]}${Number(m[2]) + 1}` : 'A1';
};

type Sheet =
  | { kind: 'ex'; dayId: string; ex: BlockExercise | null }
  | { kind: 'day'; dayId: string }
  | { kind: 'prep'; dayId: string }
  | null;

/**
 * The whole block like the spreadsheet: every lift day side by side, and every exercise
 * showing weeks 1–4. Gold = different from week 1. Tap an exercise to change any week.
 */
export function BlockBoard({ me, block, onChanged }: { me: Person; block: LiftBlock; onChanged: () => Promise<unknown> | void }) {
  const [library, setLibrary] = useState<Exercise[]>([]);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canEdit = me.coach_can_edit;
  const weeks = Array.from({ length: block.weeks }, (_, i) => i + 1);
  const used = new Set(block.days.map(d => d.weekday));

  useEffect(() => { if (canEdit) api.listExercises().then(setLibrary).catch(() => {}); }, [canEdit]);
  useEffect(() => { setSheet(null); setMsg(null); setError(null); }, [block.id]);

  const done = async (text?: string) => { setSheet(null); await onChanged(); setMsg(text ?? null); };

  const moveDay = async (d: BlockDay, weekday: number) => {
    if (weekday === d.weekday) return;
    setError(null);
    try { await api.updateBlockDay(d.id, { weekday }); await done(`${d.label} moved to ${WEEKDAY_LONG[weekday]}.`); }
    catch (e) { setError((e as Error).message); }
  };
  const addDay = async () => {
    const wd = [1, 2, 3, 4, 5, 6, 7].find(w => !used.has(w));
    if (!wd) return;
    setBusy(true); setError(null);
    try { await api.addBlockDay(block.id, wd, 'Lift', 'other'); await done(`Added a ${WEEKDAY_LONG[wd]} lift. Use the dropdown on it to pick a different day.`); }
    catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  const sheetDay = sheet ? block.days.find(d => d.id === sheet.dayId) : undefined;

  return (
    <div className="board-wrap">
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <span className="small muted" style={{ flex: 1 }}>
          Every lift side by side, weeks 1–{block.weeks} on each exercise. <b style={{ color: 'var(--gold)' }}>Gold</b> = changes from week 1. Tap an exercise to edit it.
        </span>
        {canEdit && used.size < 7 && <button className="btn ghost small" disabled={busy} onClick={addDay}>+ Add a lift day</button>}
      </div>
      <ErrorMsg error={error} />
      {msg && <div className="msg info">{msg}</div>}

      <div className="board" style={{ gridTemplateColumns: `repeat(${Math.max(block.days.length, 1)}, minmax(230px, 1fr))` }}>
        {!block.days.length && <div className="small muted">No lift days yet. Tap “+ Add a lift day”.</div>}
        {block.days.map(d => {
          const prep = [...(d.prep?.items ?? []).map(i => `${i.video_url ? '▶ ' : ''}${i.dose ? `${i.name} ${i.dose}` : i.name}`), ...(d.warmup ? [d.warmup] : [])];
          const sprints = (d.sprints ?? []).filter(Boolean);
          return (
            <div key={d.id} className="board-col">
              <select className="input board-day" aria-label={`Day for ${d.label}`} value={d.weekday} disabled={!canEdit}
                onChange={e => moveDay(d, Number(e.target.value))}>
                {[1, 2, 3, 4, 5, 6, 7].map(w => <option key={w} value={w} disabled={w !== d.weekday && used.has(w)}>{WEEKDAY_LONG[w]}{w !== d.weekday && used.has(w) ? ' (has a lift)' : ''}</option>)}
              </select>
              <button className="board-day-name" disabled={!canEdit} onClick={() => setSheet({ kind: 'day', dayId: d.id })}>
                <span>{d.label} · {d.exercises.length} exercise{d.exercises.length === 1 ? '' : 's'}</span>
                <span className="pill-soft">{focusLabel(d)}</span>
              </button>
              {d.notes && <div className="board-note">{d.notes}</div>}
              <button className="board-prep" title={[...prep, ...sprints].join(' · ')} disabled={!canEdit} onClick={() => setSheet({ kind: 'prep', dayId: d.id })}>
                <b>Prep</b> · {prep.length ? prep.join(', ') : sprints.length ? 'Sprints' : canEdit ? 'Tap to add Lifting Prep' : 'none'}
                {sprints.length > 0 && <><br /><b style={{ color: 'var(--green-text)' }}>Sprints</b> · {sameAll(sprints.map(s => s.replace(/^[^:]*:\s*/, ''))) ? `${sprints.map(s => s.split(':')[0]).join(', ')}` : sprints.join(' · ')}</>}
              </button>
              <div className="board-weeks" aria-hidden="true">{weeks.map(w => <span key={w}>WK {w}</span>)}</div>
              {d.exercises.slice().sort((a, b) => slotCmp(a.slot, b.slot)).map(e => {
                const vals = weeks.map(w => doseText(e.weeks[w - 1]));
                const flat = sameAll(vals) && /comfort|sec|min/i.test(vals[0]);
                return (
                  <button key={e.id} className="board-ex" disabled={!canEdit} onClick={() => setSheet({ kind: 'ex', dayId: d.id, ex: e })}>
                    <span className="board-ex-name"><span className="grid-slot">{e.slot}</span>{exName(e)}</span>
                    {e.cue && <span className="board-cue">{e.cue}</span>}
                    {flat
                      ? <span className="board-cells"><span className="board-cell" style={{ gridColumn: '1 / -1' }}>{vals[0]} · all {block.weeks} weeks</span></span>
                      : <span className="board-cells" style={{ gridTemplateColumns: `repeat(${block.weeks}, minmax(0, 1fr))` }}>
                          {vals.map((v, i) => {
                            const long = v.length > 7;
                            const [sets, ...reps] = v.split('×');
                            return <span key={i} className={`board-cell ${v !== vals[0] ? 'changed' : ''} ${long ? 'long' : ''}`}>{long ? <>{sets}×<br />{reps.join('×')}</> : v}</span>;
                          })}
                        </span>}
                  </button>
                );
              })}
              {canEdit && <button className="board-add" onClick={() => setSheet({ kind: 'ex', dayId: d.id, ex: null })}>+ Add exercise</button>}
            </div>
          );
        })}
      </div>

      {sheet && sheetDay && (
        <div className="board-sheet-bg" onClick={e => { if (e.target === e.currentTarget) setSheet(null); }}>
          <div className="board-sheet card" role="dialog" aria-modal="true">
            {sheet.kind === 'ex' && <AllWeeksEditor key={sheet.ex?.id ?? 'new'} block={block} day={sheetDay} ex={sheet.ex} library={library} onCancel={() => setSheet(null)} onSaved={done} />}
            {sheet.kind === 'day' && <DaySettings block={block} day={sheetDay} onCancel={() => setSheet(null)} onSaved={done} />}
            {sheet.kind === 'prep' && <b style={{ fontSize: 18 }}>{WEEKDAY_LONG[sheetDay.weekday]} · Lifting Prep</b>}
            {sheet.kind === 'prep' && <PrepEditor key={sheetDay.id} block={block} day={sheetDay} onCancel={() => setSheet(null)} onSaved={() => done('Lifting Prep saved.')} />}
          </div>
        </div>
      )}
    </div>
  );
}

/** Edit one exercise for every week at once, or move it to another day. */
function AllWeeksEditor({ block, day, ex, library, onCancel, onSaved }: {
  block: LiftBlock; day: BlockDay; ex: BlockExercise | null; library: Exercise[];
  onCancel: () => void; onSaved: (msg?: string) => void;
}) {
  const wk = (i: number) => ex?.weeks[i] ?? null;
  const [slot, setSlot] = useState(ex?.slot ?? nextSlot(day));
  const [name, setName] = useState(ex ? exName(ex) : '');
  const [rows, setRows] = useState(() => Array.from({ length: block.weeks }, (_, i) => ({
    sets: wk(i)?.sets ? String(wk(i)!.sets) : (ex ? '' : '2'), reps: wk(i)?.reps ?? '', note: wk(i)?.note ?? '',
  })));
  const [dayId, setDayId] = useState(day.id);
  const [rir, setRir] = useState(ex?.rir ?? '');
  const [cue, setCue] = useState(ex?.cue ?? '');
  const [rehab, setRehab] = useState(ex ? (ex.rehab_exercise?.name ?? ex.rehab ?? '') : '');
  const rehabMatch = useRehabMatch(rehab, library);
  const [logType, setLogType] = useState<BlockExercise['log_type']>(ex?.log_type ?? 'weight');
  const [busy, setBusy] = useState(false);
  const [removeArmed, setRemoveArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const byName = useMemo(() => new Map(library.map(l => [l.name.toLowerCase(), l])), [library]);
  const match = byName.get(name.trim().toLowerCase());
  const bad = rows.some(r => r.sets.trim() !== '' && (isNaN(parseInt(r.sets, 10)) || parseInt(r.sets, 10) < 0 || parseInt(r.sets, 10) > 20));
  const valid = slot.trim() && name.trim() && !bad;
  const target = block.days.find(d => d.id === dayId) ?? day;
  const setRow = (i: number, k: 'sets' | 'reps' | 'note', v: string) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const copyDown = () => setRows(rs => rs.map(() => ({ ...rs[0] })));

  const save = async () => {
    setBusy(true); setError(null);
    const weeks: (WeekRx | null)[] = rows.map(r => {
      const n = parseInt(r.sets, 10);
      return !isNaN(n) && n > 0 ? { sets: n, reps: r.reps.trim() || '–', ...(r.note.trim() ? { note: r.note.trim() } : {}) } : null;
    });
    // moving to a day that already uses this slot → put it at the end of that day
    const moving = target.id !== day.id;
    let s = slot.trim().toUpperCase();
    if (moving && target.exercises.some(e => e.slot === s)) s = nextSlot(target);
    const fields = {
      slot: s, exercise_id: match?.id ?? null, custom_name: match ? null : name.trim(),
      rir: rir.trim() || null, cue: cue.trim() || null, rehab: rehabMatch ? rehabMatch.name : rehab.trim() || null, rehab_exercise_id: rehabMatch?.id ?? null, log_type: logType, weeks,
    };
    const order = (target.exercises.reduce((m, e) => Math.max(m, e.sort_order), -1)) + 1;
    try {
      if (ex) await api.updateBlockExercise(ex.id, moving ? { ...fields, block_day_id: target.id, sort_order: order } : fields);
      else await api.addBlockExercise({ block_day_id: target.id, sort_order: order, ...fields });
      onSaved(`${s} ${name.trim()} saved${moving ? ` on ${WEEKDAY_LONG[target.weekday]}` : ''}.`);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const remove = async () => {
    if (!ex) return;
    if (!removeArmed) { setRemoveArmed(true); return; }
    setBusy(true); setError(null);
    try { await api.removeBlockExercise(ex.id); onSaved(`${ex.slot} ${exName(ex)} removed.`); }
    catch (e) { setError((e as Error).message); setRemoveArmed(false); }
    setBusy(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="small muted">{WEEKDAY_LONG[day.weekday].toUpperCase()} · {day.label}</div>
      <b style={{ fontSize: 18 }}>{ex ? `Edit ${ex.slot} · ${exName(ex)}` : 'Add exercise'}</b>
      <div style={{ display: 'grid', gridTemplateColumns: '70px minmax(0, 1fr)', gap: 8 }}>
        <label className="field">Slot<input className="input" value={slot} onChange={e => setSlot(e.target.value)} placeholder="A1" /></label>
        <label className="field">Exercise
          <input className="input" list="board-library" value={name} onChange={e => setName(e.target.value)} placeholder="Start typing…" autoFocus={!ex} />
        </label>
      </div>
      <datalist id="board-library">{library.filter(pickable).map(l => <option key={l.id} value={l.name} />)}</datalist>
      {name.trim() && <span className="small" style={{ color: match ? 'var(--green-text)' : 'var(--muted)' }}>{match ? (match.video_url ? 'From the Library, with video' : 'From the Library (no video yet)') : 'Not in the Library: saved as a custom name with no video'}</span>}

      <div className="board-week-rows">
        <span /><span className="small muted">Sets</span><span className="small muted">Reps</span><span className="small muted">Note (optional)</span>
        {rows.map((r, i) => (
          <div key={i} style={{ display: 'contents' }}>
            <span className="small" style={{ fontWeight: 700 }}>Week {i + 1}</span>
            <input className="input" inputMode="numeric" aria-label={`Week ${i + 1} sets`} value={r.sets} onChange={e => setRow(i, 'sets', e.target.value)} />
            <input className="input" aria-label={`Week ${i + 1} reps`} value={r.reps} onChange={e => setRow(i, 'reps', e.target.value)} placeholder="8, 6 ea, AMRAP" />
            <input className="input" aria-label={`Week ${i + 1} note`} value={r.note} onChange={e => setRow(i, 'note', e.target.value)} />
          </div>
        ))}
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className="btn ghost small" onClick={copyDown}>Copy week 1 to all weeks</button>
        <span className="small muted">Leave Sets empty (or 0) to skip it that week.</span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '90px minmax(0, 1fr)', gap: 8 }}>
        <label className="field">RIR<input className="input" value={rir} onChange={e => setRir(e.target.value)} placeholder="2" /></label>
        <label className="field">Cue (optional)<input className="input" value={cue} onChange={e => setCue(e.target.value)} /></label>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 8 }}>
        <label className="field">Day
          <select className="input" value={dayId} onChange={e => setDayId(e.target.value)}>
            {block.days.map(d => <option key={d.id} value={d.id}>{WEEKDAY_LONG[d.weekday]} · {d.label}</option>)}
          </select>
        </label>
        <label className="field">Athletes log
          <select className="input" value={logType} onChange={e => setLogType(e.target.value as BlockExercise['log_type'])}>
            <option value="weight">Weight per set</option>
            <option value="done">Done / not done</option>
            <option value="result">A result (inches, reps…)</option>
          </select>
        </label>
      </div>
      <RehabPicker id={`rehab-lib-${ex?.id ?? 'new'}`} value={rehab} onChange={setRehab} library={library} />
      <ErrorMsg error={error} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" disabled={!valid || busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        <button className="btn ghost" onClick={onCancel}>Cancel</button>
        {ex && <button className="btn ghost" style={{ marginLeft: 'auto', color: 'var(--red)' }} disabled={busy} onClick={remove}>{removeArmed ? 'Tap again to remove' : 'Remove'}</button>}
      </div>
    </div>
  );
}

/** Name, focus, coach note, warm-up line and the sprints for every week. */
function DaySettings({ block, day, onCancel, onSaved }: { block: LiftBlock; day: BlockDay; onCancel: () => void; onSaved: (msg?: string) => void }) {
  const [label, setLabel] = useState(day.label);
  const [focus, setFocus] = useState(day.focus);
  const [notes, setNotes] = useState(day.notes ?? '');
  const [warmup, setWarmup] = useState(day.warmup ?? '');
  const [sprints, setSprints] = useState(() => Array.from({ length: block.weeks }, (_, i) => day.sprints?.[i] ?? ''));
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setError(null);
    try {
      const sp = sprints.map(s => s.trim());
      await api.updateBlockDay(day.id, { label: label.trim() || day.label, focus, notes: notes.trim() || null, warmup: warmup.trim() || null, sprints: sp.some(Boolean) ? sp : [] });
      onSaved(`${WEEKDAY_LONG[day.weekday]} saved.`);
    } catch (e) { setError((e as Error).message); }
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <b style={{ fontSize: 18 }}>{WEEKDAY_LONG[day.weekday]} · day settings</b>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 110px', gap: 8 }}>
        <label className="field">Name<input className="input" value={label} onChange={e => setLabel(e.target.value)} /></label>
        <label className="field">Focus
          <select className="input" value={focus} onChange={e => setFocus(e.target.value as BlockDay['focus'])}>
            <option value="lower">Lower</option><option value="upper">Upper</option><option value="other">Other</option>
          </select>
        </label>
      </div>
      <label className="field">Coach note athletes see at the top<textarea className="input" rows={3} value={notes} onChange={e => setNotes(e.target.value)} /></label>
      <label className="field">Warm-up line before A1<input className="input" value={warmup} onChange={e => setWarmup(e.target.value)} /></label>
      <div className="small muted">Sprints (e.g. "10/10: 1 × 90%, 2 × 95%"). Leave blank for no sprints.</div>
      {sprints.map((s, i) => (
        <label key={i} className="field">Week {i + 1}
          <input className="input" value={s} onChange={e => setSprints(v => v.map((x, j) => (j === i ? e.target.value : x)))} />
        </label>
      ))}
      <ErrorMsg error={error} />
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn" onClick={save}>Save</button>
        <button className="btn ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
