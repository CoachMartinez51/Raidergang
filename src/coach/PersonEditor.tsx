import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { prettyDay } from '../lib/dates';
import { autoDose, emptyPerson, fitsGoodsSection, fullName, GOODS_LABELS, pickable, type Checkin, type Drill, type Exercise, type Goal, type GoalKind, type GoodsSection, type Person, type PersonDraft } from '../lib/types';
import { ErrorMsg, RpeBadge } from '../ui/common';
import type { RosterData } from './CoachHome';
import { GoodsCard } from '../ui/Goods';
import { LiftChart } from '../ui/LiftChart';
import { PlayerBlocks } from './PlayerBlocks';
import { PlayerThrowing } from './Throwing';
import { WeightChart } from '../ui/WeightChart';
import { RehabPanel } from './Lifts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KINDS: [GoalKind, string][] = [['body', 'BODY'], ['ball', 'BALL'], ['game', 'GAME']];

type PTab = 'info' | 'lift' | 'throw' | 'goods';

export function PersonEditor({ me, person, data, onClose, onSaved }: {
  me: Person; person: Person | null; data: RosterData; onClose: () => void; onSaved: () => void;
}) {
  const isNew = !person;
  const canEdit = me.coach_can_edit;
  const isAdmin = me.is_admin;
  const [d, setD] = useState<PersonDraft>(() => person ? { ...person } : emptyPerson());
  const [goodsKey, setGoodsKey] = useState(0);
  const [ptab, setPtab] = useState<PTab>('info');
  const [aliases, setAliases] = useState((person?.aliases ?? []).join(', '));
  const [groupIds, setGroupIds] = useState<string[]>(() => person ? data.members.filter(m => m.person_id === person.id).map(m => m.group_id) : []);
  const [groups, setGroups] = useState(data.groups);
  const [newGroup, setNewGroup] = useState('');
  const [goals, setGoals] = useState<Partial<Record<GoalKind, Goal>>>({});
  const [goalText, setGoalText] = useState<Record<GoalKind, string>>({ body: '', ball: '', game: '' });
  const [history, setHistory] = useState<Checkin[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!person) return;
    api.currentGoals(person.id).then(g => {
      setGoals(g);
      setGoalText({ body: g.body?.body ?? '', ball: g.ball?.body ?? '', game: g.game?.body ?? '' });
    }).catch(() => {});
    api.checkinHistory(person.id, 30).then(setHistory).catch(() => {});
  }, [person]);

  const set = <K extends keyof PersonDraft>(k: K, v: PersonDraft[K]) => setD(x => ({ ...x, [k]: v }));
  const isSelf = person?.id === me.id;
  const valid = d.first_name.trim() && d.last_name.trim() && EMAIL_RE.test(d.email.trim())
    && (d.is_coach || d.is_pitcher || d.is_position_player || d.is_individual_pro);

  const addGroup = async () => {
    const name = newGroup.trim(); if (!name) return;
    try { const g = await api.createGroup(name); setGroups(gs => [...gs, g]); setGroupIds(ids => [...ids, g.id]); setNewGroup(''); }
    catch (e) { setError((e as Error).message); }
  };

  const save = async () => {
    setBusy(true); setError(null);
    try {
      const draft: PersonDraft = {
        ...d,
        first_name: d.first_name.trim(), last_name: d.last_name.trim(), email: d.email.trim().toLowerCase(),
        aliases: aliases.split(',').map(s => s.trim()).filter(Boolean),
        trackman_pitcher_id: d.trackman_pitcher_id?.trim() || null,
        goal_weight: d.goal_weight?.trim() || null,
        goods_note: d.goods_note?.trim() || null,
        coach_can_edit: d.is_coach ? d.coach_can_edit || d.is_admin : true,
        is_admin: d.is_coach && d.is_admin,
      };
      const saved = isNew ? await api.addPerson(draft) : await api.updatePerson(person!.id, draft);
      await api.setGroups(saved.id, groupIds);
      if (draft.is_pitcher) {
        for (const [k] of KINDS) {
          const t = goalText[k].trim();
          if (t && t !== (goals[k]?.body ?? '')) await api.addGoal(saved.id, k, t);
        }
      }
      onSaved();
    } catch (e) {
      const m = (e as Error).message;
      setError(/duplicate|unique/i.test(m) ? 'That email is already on the roster.' : m);
    }
    setBusy(false);
  };

  const Toggle = ({ on, label, onClick, disabled }: { on: boolean; label: string; onClick: () => void; disabled?: boolean }) => (
    <button type="button" className={`toggle ${on ? 'on' : ''}`} disabled={disabled} onClick={onClick} style={disabled ? { opacity: 0.6, cursor: 'default' } : undefined}>{label}</button>
  );

  const ro = !canEdit;
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', zIndex: 50, display: 'flex', justifyContent: 'flex-end' }} onClick={onClose}>
      <div className="drawer" style={{ width: '100%', maxWidth: 520, height: '100%', overflowY: 'auto', background: 'var(--bg)', borderLeft: '1px solid var(--line)', padding: 'calc(env(safe-area-inset-top) + 16px) 16px calc(env(safe-area-inset-bottom) + 40px)', display: 'flex', flexDirection: 'column', gap: 14 }}
        onClick={e => e.stopPropagation()}>
        <div className="row">
          <h2 style={{ margin: 0, fontFamily: "'Space Grotesk', Inter, sans-serif" }}>{isNew ? 'Add person' : fullName(person!)}</h2>
          <button className="btn ghost small close-btn" onClick={onClose}>Close</button>
        </div>
        {ro && <div className="msg info">You have view-only access.</div>}
        {!isNew && (
          <nav className="tabs tabs-even card-tabs" aria-label="Player sections">
            {([['info', 'Info'], ['lift', 'Lift'], ...(person!.is_pitcher ? [['throw', 'Throw']] : []), ...(!person!.is_coach ? [['goods', 'Goods']] : [])] as [PTab, string][]).map(([k, l]) => (
              <button key={k} className={`tab ${ptab === k ? 'on' : ''}`} onClick={() => setPtab(k)}>{l}</button>
            ))}
          </nav>
        )}

        {(isNew || ptab === 'info') && <>
        <div className="card">
          <div className="grid2">
            <label className="field">First name<input className="input" disabled={ro} value={d.first_name} onChange={e => set('first_name', e.target.value)} /></label>
            <label className="field">Last name<input className="input" disabled={ro} value={d.last_name} onChange={e => set('last_name', e.target.value)} /></label>
          </div>
          <label className="field">Gmail they'll sign in with
            <input className="input" type="email" autoCapitalize="none" disabled={ro || (!isNew && !isAdmin)} value={d.email} onChange={e => set('email', e.target.value)} />
          </label>
          <label className="field">Other spellings (comma separated)
            <input className="input" disabled={ro} placeholder="e.g. Galuski, Galusky" value={aliases} onChange={e => setAliases(e.target.value)} />
          </label>
          <label className="field">Goal weight (optional)
            <input className="input" disabled={ro} placeholder="e.g. 204-207" value={d.goal_weight ?? ''} onChange={e => set('goal_weight', e.target.value)} />
          </label>
          <label className="field">Trackman pitcher ID (optional)
            <input className="input" disabled={ro} value={d.trackman_pitcher_id ?? ''} onChange={e => set('trackman_pitcher_id', e.target.value)} />
          </label>
        </div>
        {!isNew && !person!.is_coach && <ReminderRow person={person!} canEdit={!ro} />}

        <div className="card">
          <span className="small muted">Athlete roles</span>
          <div className="chips">
            <Toggle disabled={ro} on={d.is_pitcher} label="Pitcher" onClick={() => set('is_pitcher', !d.is_pitcher)} />
            <Toggle disabled={ro} on={d.is_position_player} label="Position player" onClick={() => set('is_position_player', !d.is_position_player)} />
            <Toggle disabled={ro} on={d.is_individual_pro} label="Individual/Pro" onClick={() => set('is_individual_pro', !d.is_individual_pro)} />
          </div>
          <span className="small muted">Groups</span>
          <div className="chips">
            {groups.map(g => (
              <Toggle key={g.id} disabled={ro} on={groupIds.includes(g.id)} label={g.name}
                onClick={() => setGroupIds(ids => ids.includes(g.id) ? ids.filter(x => x !== g.id) : [...ids, g.id])} />
            ))}
          </div>
          {!ro && (
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="input" placeholder="New group name" value={newGroup} onChange={e => setNewGroup(e.target.value)} />
              <button className="btn ghost small" style={{ height: 44 }} onClick={addGroup}>Add</button>
            </div>
          )}
        </div>

        {isAdmin && (
          <div className="card">
            <span className="small muted">Coach access (admin only)</span>
            <div className="chips">
              <Toggle on={d.is_coach} label="Coach" disabled={isSelf} onClick={() => set('is_coach', !d.is_coach)} />
              {d.is_coach && <Toggle on={d.coach_can_edit} label="Can edit programs" disabled={d.is_admin} onClick={() => set('coach_can_edit', !d.coach_can_edit)} />}
              {d.is_coach && <Toggle on={d.is_admin} label="Admin" disabled={isSelf} onClick={() => set('is_admin', !d.is_admin)} />}
            </div>
            {!isNew && (
              <div className="row">
                <span className="small muted">{d.active ? 'Active: can sign in' : 'Inactive: cannot sign in, history kept'}</span>
                <Toggle on={d.active} label={d.active ? 'Active' : 'Inactive'} disabled={isSelf} onClick={() => set('active', !d.active)} />
              </div>
            )}
          </div>
        )}

        {d.is_pitcher && (
          <div className="card">
            <h2>Objectives</h2>
            <span className="small muted">Edits are saved as new versions; old goals stay in history.</span>
            {KINDS.map(([k, label]) => (
              <label key={k} className="field">{label}
                <textarea className="input" disabled={ro} value={goalText[k]} onChange={e => setGoalText(t => ({ ...t, [k]: e.target.value }))} />
              </label>
            ))}
          </div>
        )}

        <ErrorMsg error={error} />
        {!ro && <button className="btn" disabled={!valid || busy} onClick={save}>{busy ? 'Saving…' : isNew ? 'Add to roster' : 'Save changes'}</button>}
        {!valid && !ro && <span className="small muted">Needs a first and last name, a valid email, and at least one role.</span>}

        {!isNew && !person!.is_coach && <WeightChart personId={person!.id} goal={d.goal_weight} />}

        {!isNew && !d.is_coach && (
          <div className="card" style={{ gap: 8 }}>
            <h2>Check-ins · last 30 days</h2>
            {!history.length && <span className="small muted">None yet.</span>}
            {history.map(c => (
              <div key={c.id} className="row small">
                <span className="muted" style={{ width: 90 }}>{prettyDay(c.checkin_date)}</span>
                <span style={{ width: 70 }}>{c.bodyweight ?? '–'} lb</span>
                <span style={{ flex: 1 }} className="muted">{c.note ?? ''}</span>
                <RpeBadge n={c.readiness} />
              </div>
            ))}
          </div>
        )}
        </>}

        {!isNew && ptab === 'lift' && <>
          <PlayerBlocks me={me} person={person!} />
          <LiftChart personId={person!.id} title="Lifts over time" />
          <RehabPanel me={me} person={person!} />
        </>}
        {!isNew && ptab === 'throw' && <PlayerThrowing me={me} person={person!} />}
        {!isNew && ptab === 'goods' && <>
          <div className="card">
            <label className="field">Note at the top of his Goods (optional)
              <textarea className="input" rows={2} maxLength={1000} disabled={ro} placeholder="e.g. Get after it this winter" value={d.goods_note ?? ''} onChange={e => set('goods_note', e.target.value)} />
            </label>
            {!ro && (d.goods_note ?? '') !== (person!.goods_note ?? '') && <button className="btn small" style={{ alignSelf: 'flex-start' }} disabled={!valid || busy} onClick={save}>{busy ? 'Saving…' : 'Save note'}</button>}
          </div>
          {!ro && <AddGoods person={person!} onAdded={() => setGoodsKey(k => k + 1)} />}
          <GoodsCard key={goodsKey} personId={person!.id} note={d.goods_note} editable={!ro} />
        </>}
      </div>
    </div>
  );
}

/** 11 AM reminder status for one athlete, with "Ask again" to put the turn-on card back on his Today. */
function ReminderRow({ person, canEdit }: { person: Person; canEdit: boolean }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [asked, setAsked] = useState(person.push_ask_again_at ?? null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.pushPeople().then(ids => setOn(ids.includes(person.id))).catch(() => setOn(null)); }, [person.id]);
  const ask = async () => {
    setError(null);
    try { await api.pushAskAgain(person.id); setAsked(new Date().toISOString()); }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <div className="card" style={{ gap: 6 }}>
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <span><b>🔔 11 AM reminder</b> · {on === null ? '…' : on ? <span style={{ color: 'var(--green-text)' }}>On ✓</span> : <span className="muted">Not turned on</span>}</span>
        {canEdit && <button className="btn ghost small" style={{ marginLeft: 'auto' }} onClick={ask}>{asked ? 'Ask again ✓' : 'Ask him again'}</button>}
      </div>
      <span className="small muted">
        {asked ? `Asked ${new Date(asked).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}. The reminder card is back at the top of his Today until he turns it on${on ? ' or taps “Got it” (he can send himself a test)' : ''}.`
          : 'Ask again puts the “turn on the 11 AM reminder” card back on his Today, even if he tapped Not now.'}
      </span>
      {error && <span className="small" style={{ color: 'var(--red)' }}>{error}</span>}
    </div>
  );
}

/** Add one Library exercise or drill straight to this player's Goods: pick the section first, then search just that part of the Library. */
function AddGoods({ person, onAdded }: { person: Person; onAdded: () => void }) {
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [drills, setDrills] = useState<Drill[]>([]);
  const [section, setSection] = useState<GoodsSection>('correctives');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<{ id: string; name: string; drill: boolean } | null>(null);
  const [day, setDay] = useState<'A' | 'B' | 'both' | 'any'>(person.is_pitcher ? 'A' : 'any');
  const [dose, setDose] = useState('');
  const [typed, setTyped] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    Promise.all([api.listExercises(), person.is_pitcher ? api.listDrills().catch(() => [] as Drill[]) : Promise.resolve([] as Drill[])])
      .then(([ex, dr]) => { setExercises(ex.filter(pickable)); setDrills(dr.filter(d => d.active)); }).catch(() => {});
  }, [person.is_pitcher]);

  const isPlyo = section.endsWith('_plyos');
  const term = q.trim().toLowerCase();
  const pool = useMemo(() => (isPlyo
    ? drills.map(d => ({ id: d.id, name: d.name, drill: true, sub: d.drill_type ?? '' }))
    : exercises.filter(e => fitsGoodsSection(e, section)).map(e => ({ id: e.id, name: e.name, drill: false, sub: e.subcategory ?? '' })))
    .filter(x => !term || x.name.toLowerCase().includes(term))
    .sort((a, b) => a.name.localeCompare(b.name)), [isPlyo, drills, exercises, section, term]);

  // the standard dose (drills 1-2 x 5-8, soft tissue 1-3 min) unless the coach typed their own
  const auto = autoDose(section, !!picked?.drill);
  useEffect(() => { if (!typed) setDose(auto); }, [auto, typed]);
  const sections = (Object.keys(GOODS_LABELS) as GoodsSection[]).filter(k => person.is_pitcher || !/plyos|feels/.test(k));
  const daySection = section === 'soft_tissue' || section === 'correctives';
  const pickSection = (k: GoodsSection) => { setSection(k); setPicked(null); setQ(''); setMsg(null); };

  const add = async () => {
    if (!picked) return;
    setBusy(true); setError(null); setMsg(null);
    const days: ('A' | 'B' | 'any')[] = !daySection ? ['any'] : day === 'both' ? ['A', 'B'] : [day];
    try {
      await api.prescribeGoods(days.map(dy => ({
        person_id: person.id, day: dy, section, exercise_id: picked.drill ? null : picked.id, drill_id: picked.drill ? picked.id : null,
        dose: dose.trim() || null, balls: null, note: note.trim() || null, sort_order: 999,
      })));
      setMsg(`Added ${picked.name}.`); setPicked(null); setQ(''); setTyped(false); setNote(''); onAdded();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <div className="card" style={{ gap: 8 }}>
      <b>Add to {person.first_name}'s Goods</b>
      <div className="chips">
        {sections.map(k => <button key={k} className={`toggle ${section === k ? 'on' : ''}`} onClick={() => pickSection(k)}>{GOODS_LABELS[k]}</button>)}
      </div>
      {!picked ? (
        <>
          <input className="input" placeholder={`Search ${isPlyo ? 'throwing drills' : GOODS_LABELS[section].toLowerCase()}…`} value={q} onChange={e => { setQ(e.target.value); setMsg(null); }} />
          <div className="goods-pick-list">
            {pool.map(x => (
              <button key={(x.drill ? 'd' : 'e') + x.id} className="goods-pick" onClick={() => { setPicked(x); setMsg(null); }}>
                <span>{x.name}</span>{x.sub && <span className="small muted">{x.sub}</span>}
              </button>
            ))}
            {!pool.length && <span className="small muted" style={{ padding: 8 }}>{term ? 'Nothing matches.' : 'Nothing in this part of the Library yet.'} Add it in Library first so it has a video.</span>}
          </div>
          <span className="small muted">{pool.length} {isPlyo ? 'throwing drill' : 'exercise'}{pool.length === 1 ? '' : 's'}{term ? ' match' : ' in ' + GOODS_LABELS[section]}</span>
        </>
      ) : (
        <div className="row goods-picked">
          <b style={{ flex: 1 }}>{picked.name}</b>
          <button className="btn ghost small" onClick={() => setPicked(null)}>Change</button>
        </div>
      )}
      <div className="grid2">
        <label className="field">Sets / reps (optional)<input className="input" value={dose} onChange={e => { setDose(e.target.value); setTyped(true); }} placeholder="2 x 10 ea" /></label>
        {daySection ? (
          <label className="field">Day
            <select className="input" value={day} onChange={e => setDay(e.target.value as typeof day)}>
              <option value="any">Every day</option><option value="A">Day A</option><option value="B">Day B</option><option value="both">Day A and B</option>
            </select>
          </label>
        ) : <span />}
      </div>
      <label className="field">Note (optional)<input className="input" value={note} onChange={e => setNote(e.target.value)} /></label>
      <ErrorMsg error={error} />
      <div className="row" style={{ gap: 8 }}>
        <button className="btn" disabled={!picked || busy} onClick={add}>{busy ? 'Adding…' : 'Add to Goods'}</button>
        {msg && <span className="small" style={{ color: 'var(--green-text)' }}>{msg}</span>}
      </div>
      {!person.is_pitcher && <span className="small muted">He sees it at the top of his Lift tab, and on Today.</span>}
    </div>
  );
}
