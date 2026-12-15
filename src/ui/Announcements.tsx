import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { addDays, isoDay, prettyDay } from '../lib/dates';
import { isoWeekday } from '../lib/lifts';
import type { Announcement, Person } from '../lib/types';
import { ErrorMsg } from './common';
import { Section } from './Work';

/** Athlete Today: the coach's note(s) for today. Small; nothing shows when there isn't one. */
export function AnnouncementBanner({ day }: { day: string }) {
  const [list, setList] = useState<Announcement[]>([]);
  useEffect(() => {
    api.announcements(day).then(l => { setList(l); if (l.length) api.markAnnouncementsSeen(l.slice(0, 3).map(a => a.id)).catch(() => {}); }).catch(() => setList([]));
  }, [day]);
  if (!list.length) return null;
  return (
    <div className="announce" role="status">
      {list.slice(0, 3).map(a => (
        <div key={a.id} className="announce-item">
          <span className="announce-tag">📣 From the coaches</span>
          <span className="announce-body">{a.body}</span>
        </div>
      ))}
    </div>
  );
}

type Span = 'today' | 'tomorrow' | 'week' | 'pick';

/** Coach Today: post a short announcement every athlete sees at the top of their Today. */
export function AnnouncementComposer({ me, people }: { me: Person; people: Person[] }) {
  const today = isoDay();
  const [list, setList] = useState<Announcement[]>([]);
  const [body, setBody] = useState('');
  const [span, setSpan] = useState<Span>('today');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [reads, setReads] = useState<{ announcement_id: string; person_id: string }[]>([]);
  const [showWho, setShowWho] = useState<string | null>(null);
  const load = () => api.announcements(null).then(async l => {
    setList(l);
    setReads(await api.announcementReads(l.filter(a => a.ends_on >= today).map(a => a.id)).catch(() => []));
  }).catch(() => setList([]));
  const athletes = people.filter(p => p.active && !p.is_coach);
  useEffect(() => { load(); }, []);

  const sunday = addDays(today, 7 - isoWeekday(today));
  const range: [string, string] = span === 'today' ? [today, today] : span === 'tomorrow' ? [addDays(today, 1), addDays(today, 1)]
    : span === 'week' ? [today, sunday] : [from, to < from ? from : to];
  const live = list.filter(a => a.ends_on >= today);
  const who = (id: string | null) => { const p = people.find(x => x.id === id); return p ? `Coach ${p.last_name}` : 'Coach'; };
  const when = (a: Announcement) => a.starts_on === a.ends_on
    ? (a.starts_on === today ? 'Today' : prettyDay(a.starts_on))
    : `${a.starts_on <= today ? 'Now' : prettyDay(a.starts_on)} → ${prettyDay(a.ends_on)}`;

  const post = async () => {
    setBusy(true); setError(null); setMsg(null);
    try {
      await api.postAnnouncement(body, range[0], range[1]);
      setBody(''); setSpan('today'); await load();
      setMsg(range[0] === today ? 'Posted. Athletes see it at the top of Today.' : `Scheduled for ${prettyDay(range[0])}.`);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const remove = async (id: string) => {
    if (sure !== id) { setSure(id); return; }
    setError(null);
    try { await api.removeAnnouncement(id); setSure(null); await load(); }
    catch (e) { setError((e as Error).message); }
  };

  return (
    <Section id="coach-announce" title="📣 Announcement" peek={live.length ? `${live.length} showing: “${live[0].body.slice(0, 48)}${live[0].body.length > 48 ? '…' : ''}”` : 'Post a note to the top of every athlete\'s Today'}>
      {live.map(a => (
        <div key={a.id} className="announce-item" style={{ alignItems: 'flex-start' }}>
          <span className="announce-tag">{when(a)} · {who(a.created_by)}</span>
          <span className="announce-body" style={{ flex: 1 }}>{a.body}</span>
          {me.coach_can_edit && <button className="btn ghost small" onClick={() => remove(a.id)}>{sure === a.id ? 'Take down?' : 'Remove'}</button>}
          {a.starts_on <= today && (() => {
            const seen = new Set(reads.filter(r => r.announcement_id === a.id).map(r => r.person_id));
            const n = athletes.filter(p => seen.has(p.id)).length;
            const notYet = athletes.filter(p => !seen.has(p.id));
            return (
              <div style={{ flexBasis: '100%', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <button className="link-btn small" style={{ alignSelf: 'flex-start' }} onClick={() => setShowWho(w => (w === a.id ? null : a.id))}>
                  👀 Seen by {n} of {athletes.length}{notYet.length ? (showWho === a.id ? ' ▾' : ' ▸') : ' ✓'}
                </button>
                {showWho === a.id && notYet.length > 0 && <span className="small muted">Not yet: {notYet.map(p => `${p.first_name} ${p.last_name}`).join(', ')}</span>}
              </div>
            );
          })()}
        </div>
      ))}
      {me.coach_can_edit && (
        <>
          <textarea className="input" rows={2} maxLength={500} placeholder="e.g. Lift moved to 3:00 today. Bring your Goods sheet." value={body} onChange={e => setBody(e.target.value)} />
          <div className="chips" style={{ alignItems: 'center' }}>
            <span className="small muted">Show</span>
            {([['today', 'Today'], ['tomorrow', 'Tomorrow'], ['week', 'Through Sunday'], ['pick', 'Pick dates']] as [Span, string][]).map(([k, l]) =>
              <button key={k} className={`toggle ${span === k ? 'on' : ''}`} onClick={() => setSpan(k)}>{l}</button>)}
          </div>
          {span === 'pick' && (
            <div className="grid2">
              <label className="field">From<input className="input" type="date" min={today} value={from} onChange={e => setFrom(e.target.value)} /></label>
              <label className="field">Through<input className="input" type="date" min={from} value={to} onChange={e => setTo(e.target.value)} /></label>
            </div>
          )}
          <div className="row" style={{ gap: 8 }}>
            <span className="small muted">{body.length}/500</span>
            <button className="btn" style={{ marginLeft: 'auto' }} disabled={!body.trim() || busy} onClick={post}>{busy ? 'Posting…' : 'Post'}</button>
          </div>
        </>
      )}
      {msg && <div className="small" style={{ color: 'var(--green-text)' }}>{msg}</div>}
      <ErrorMsg error={error} />
    </Section>
  );
}
