import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { prettyDay } from '../lib/dates';
import { fullName, type Person, type SwapRequest } from '../lib/types';
import { ErrorMsg } from './common';

const REASONS: [SwapRequest['reason'], string][] = [['pain', 'It hurts'], ['equipment', 'No equipment'], ['other', 'Other']];
const reasonText = (r: SwapRequest['reason']) => REASONS.find(x => x[0] === r)?.[1] ?? r;

/** Athlete, inside an exercise: "Need a swap?" → reason + note → coach sees it on Today. */
export function SwapAsk({ exerciseId, exerciseName, date, mine, onSent }: {
  exerciseId: string; exerciseName: string; date: string; mine: SwapRequest[]; onSent: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<SwapRequest['reason'] | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = mine.find(r => r.block_exercise_id === exerciseId);

  const send = async () => {
    if (!reason) return;
    setBusy(true); setError(null);
    try { await api.askSwap({ block_exercise_id: exerciseId, exercise_name: exerciseName, for_date: date, reason, note: note.trim() || null }); setOpen(false); setNote(''); setReason(null); onSent(); }
    catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  if (latest && !latest.resolved_at) return <div className="small swap-status">🔁 Swap asked ({reasonText(latest.reason).toLowerCase()}). Coach will get back to you.</div>;
  return (
    <>
      {latest?.coach_reply && <div className="msg info small"><b>Coach on your swap:</b> {latest.coach_reply}</div>}
      {!open ? (
        <button className="link-btn small" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(true)}>Need a swap?</button>
      ) : (
        <div className="swap-box">
          <b className="small">Ask for a different exercise</b>
          <div className="chips">{REASONS.map(([k, l]) => <button key={k} className={`toggle ${reason === k ? 'on' : ''}`} onClick={() => setReason(k)}>{l}</button>)}</div>
          <input className="input" maxLength={500} placeholder="What's going on? (optional)" value={note} onChange={e => setNote(e.target.value)} />
          <ErrorMsg error={error} />
          <div className="row" style={{ gap: 8 }}>
            <button className="btn small" disabled={!reason || busy} onClick={send}>{busy ? 'Sending…' : 'Send to coach'}</button>
            <button className="btn ghost small" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
    </>
  );
}

/** Coach Today: open swap requests, answer + mark done. */
export function SwapInbox({ me, people, onOpen }: { me: Person; people: Person[]; onOpen: (p: Person) => void }) {
  const [list, setList] = useState<SwapRequest[] | null>(null);
  const [reply, setReply] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const load = () => api.swapRequests({ open: true }).then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  if (!list?.length) return null;
  const done = async (id: string) => {
    setError(null);
    try { await api.resolveSwap(id, reply[id] ?? null); await load(); }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <div className="card" style={{ gap: 10, borderColor: 'var(--gold)' }}>
      <div className="row"><h2>🔁 Swap requests</h2><span className="small muted">{list.length} open</span></div>
      {list.map(r => {
        const p = people.find(x => x.id === r.person_id);
        return (
          <div key={r.id} className="swap-row">
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              {p ? <button className="name-chip" onClick={() => onOpen(p)}>{fullName(p)}</button> : <b>Athlete</b>}
              <span className="small"><b>{r.exercise_name}</b> · {reasonText(r.reason)} · {prettyDay(r.for_date)}</span>
            </div>
            {r.note && <div className="small" style={{ fontStyle: 'italic' }}>“{r.note}”</div>}
            {me.coach_can_edit && (
              <div className="row" style={{ gap: 8 }}>
                <input className="input" style={{ flex: 1, height: 38 }} maxLength={500} placeholder="Reply he'll see (e.g. Do Goblet Squat instead)" value={reply[r.id] ?? ''} onChange={e => setReply(x => ({ ...x, [r.id]: e.target.value }))} />
                <button className="btn small" onClick={() => done(r.id)}>Done</button>
              </div>
            )}
          </div>
        );
      })}
      <span className="small muted">To change it for good, edit his lift (roster card → Lift block → Make his own copy) or turn on the rehab option.</span>
      <ErrorMsg error={error} />
    </div>
  );
}
