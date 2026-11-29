import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { pushState, resyncReminders, turnOnReminders, type PushState } from '../lib/push';
import type { Person } from '../lib/types';

const SNOOZE = 'rg-reminder-snooze';
const SNOOZED_AT = 'rg-reminder-snoozed-at';
const ACK = 'rg-reminder-ack';
const get = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

/**
 * Small card asking the athlete to turn on the 11 AM check-in reminder. Disappears once it's on.
 * A coach can tap "Ask again" on the roster card: the card comes back even if he tapped "Not now".
 */
export function ReminderCard({ me }: { me: Person }) {
  const asked = me.push_ask_again_at ?? '';
  // coach asked after he last tapped "Not now" / "Got it"
  const askedAgain = !!asked && asked > get(SNOOZED_AT) && asked > get(ACK);
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [hidden, setHidden] = useState(() => !askedAgain && Number(get(SNOOZE) || 0) > Date.now());
  useEffect(() => {
    pushState().then(async st => {
      // phone says it's on but the server lost it (expired, new key…): quietly save it again
      if (st === 'on' && !(await api.pushMine().catch(() => true))) await resyncReminders().catch(() => {});
      setState(st);
    }).catch(() => setState('unsupported'));
  }, []);

  if (hidden || !state || state === 'unsupported' || (state === 'on' && !msg && !askedAgain)) return null;
  const snooze = () => { put(SNOOZE, String(Date.now() + 14 * 864e5)); put(SNOOZED_AT, new Date().toISOString()); setHidden(true); };
  const gotIt = () => { put(ACK, new Date().toISOString()); setHidden(true); };
  const test = async () => {
    setBusy(true); setErr(null);
    try { await resyncReminders(); await api.sendTestPush(); setMsg('Test sent. You should get it in a few seconds.'); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const on = async () => {
    setBusy(true); setErr(null);
    try { await turnOnReminders(); setState('on'); setMsg('Done. A test notification is on its way.'); }
    catch (e) { setErr((e as Error).message); setState(await pushState().catch(() => state)); }
    setBusy(false);
  };

  return (
    <div className="card reminder-card">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontWeight: 700 }}>🔔 11 AM check-in reminder</div>
          {msg ? <div className="small" style={{ color: 'var(--green-text)' }}>{msg}</div>
            : state === 'needs-install' ? <div className="small muted">Add Raidergang to your Home Screen first: tap <b>Share</b> → <b>Add to Home Screen</b>, then open it from that icon and come back here.</div>
            : state === 'blocked' ? <div className="small muted">Notifications are blocked. Turn them on in Settings → Notifications → Raidergang.</div>
            : state === 'on' ? <div className="small muted">Coach asked you to check this. Reminders are on for this phone ✓. Tap “Send me a test” to make sure they come through.</div>
            : <div className="small muted">If you haven't logged your weight and RPE by 11, we'll nudge you. That's the only notification we send.</div>}
          {err && <div className="small" style={{ color: '#FF9C9C' }}>{err}</div>}
        </div>
      </div>
      {!msg && (
        <div style={{ display: 'flex', gap: 8 }}>
          {state === 'off' && <button className="btn small" disabled={busy} onClick={on}>{busy ? 'Turning on…' : 'Turn on'}</button>}
          {state === 'on' && <button className="btn small" disabled={busy} onClick={test}>{busy ? 'Sending…' : 'Send me a test'}</button>}
          {state === 'on' ? <button className="btn ghost small" onClick={gotIt}>Got it</button> : <button className="btn ghost small" onClick={snooze}>Not now</button>}
        </div>
      )}
    </div>
  );
}
