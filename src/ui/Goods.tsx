import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { autoDose, GOODS_LABELS, type GoodsItem, type GoodsSection } from '../lib/types';

const DAY_SECTIONS: GoodsSection[] = ['soft_tissue', 'correctives'];
const ANY_SECTIONS: GoodsSection[] = ['feels', 'half_plyos', 'full_plyos'];

function Item({ it, onRemove, handle, dragging }: {
  it: GoodsItem; onRemove?: (it: GoodsItem) => void;
  /** Drag handle props (coaches who can edit) */
  handle?: { onPointerDown: (e: React.PointerEvent) => void };
  dragging?: boolean;
}) {
  const [sure, setSure] = useState(false);
  // no sets/reps given: use the standard dose (drills 1-2 x 5-8, soft tissue 1-3 min)
  const dose = it.dose || autoDose(it.section, !!it.drill_id || it.section.endsWith('_plyos'));
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 4000); return () => clearTimeout(t); }, [sure]);
  return (
    <div className={`row goods-item ${dragging ? 'dragging' : ''}`} data-goods-id={it.id} style={{ alignItems: 'flex-start', padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
      {handle && <span className="goods-handle" aria-label={`Drag to move ${it.name}`} role="button" {...handle}>⠿</span>}
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 14, fontWeight: 600 }}>{it.name}</div>
        <div className="small muted">
          {[dose, it.balls].filter(Boolean).join(' · ')}
          {it.note ? <span style={{ color: 'var(--gold)' }}>{(dose || it.balls) ? ' · ' : ''}{it.note}</span> : null}
        </div>
      </div>
      {it.video_url
        ? <a href={it.video_url} target="_blank" rel="noreferrer" className="small" style={{ fontWeight: 600, flexShrink: 0, paddingTop: 2 }}>Video ↗</a>
        : <span className="small muted" style={{ flexShrink: 0 }}>No video</span>}
      {onRemove && (
        <button className={`goods-x ${sure ? 'sure' : ''}`} aria-label={`Remove ${it.name}`}
          onClick={() => sure ? onRemove(it) : setSure(true)}>{sure ? 'Remove' : '✕'}</button>
      )}
    </div>
  );
}

/**
 * One section of the Goods. Coaches who can edit drag the ⠿ handle to reorder (works with a finger on iPad,
 * or a mouse); the new order saves when they let go.
 */
function Section({ title, items, onRemove, onReorder }: {
  title: string; items: GoodsItem[]; onRemove?: (it: GoodsItem) => void; onReorder?: (ids: string[]) => Promise<void>;
}) {
  const [order, setOrder] = useState<string[] | null>(null);   // live order while dragging
  const [dragId, setDragId] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  if (!items.length) return null;
  const list = order ? order.map(id => items.find(i => i.id === id)!).filter(Boolean) : items;

  const start = (id: string) => (e: React.PointerEvent) => {
    if (!onReorder || items.length < 2) return;
    e.preventDefault();
    let cur = items.map(i => i.id);
    setOrder(cur); setDragId(id);
    const move = (ev: PointerEvent) => {
      const rows = [...(box.current?.querySelectorAll<HTMLElement>('[data-goods-id]') ?? [])];
      const others = rows.filter(r => r.dataset.goodsId !== id);
      let at = others.findIndex(r => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
      if (at < 0) at = others.length;
      const next = others.map(r => r.dataset.goodsId!); next.splice(at, 0, id);
      if (next.join() !== cur.join()) { cur = next; setOrder(next); }
    };
    const up = async () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      setDragId(null);
      if (cur.join() !== items.map(i => i.id).join()) await onReorder(cur);
      setOrder(null);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };

  return (
    <div ref={box}>
      <div className="small" style={{ fontWeight: 700, color: 'var(--gold)', letterSpacing: 0.5, textTransform: 'uppercase', marginTop: 6 }}>{title}</div>
      {list.map(it => <Item key={it.id} it={it} onRemove={onRemove} dragging={dragId === it.id}
        handle={onReorder && items.length > 1 ? { onPointerDown: start(it.id) } : undefined} />)}
    </div>
  );
}

/** The athlete's current Goods. Used on the athlete Today screen and in the coach's player view. */
/** Day A correctives on Mon/Wed/Fri, Day B on Tue/Thu/Sat, none on Sunday. */
export function goodsDayFor(iso: string): 'A' | 'B' | null {
  const [y, m, d] = iso.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sun
  return wd === 0 ? null : wd % 2 === 1 ? 'A' : 'B';
}

/**
 * The athlete's Goods for a given day. Athletes see only that day's Day A/B correctives;
 * coaches (allDays) can flip between A and B.
 */
export function GoodsCard({ personId, title = 'The Goods', note, date, allDays, editable, plyos }: {
  personId: string; title?: string; note?: string | null; date?: string; allDays?: boolean;
  /** Today's throw: 'half' shows only half plyos, 'none' hides plyos, 'full' shows all. Leave out to show everything. */
  plyos?: 'none' | 'half' | 'full';
  /** Coaches who can edit get a remove button on each item. */
  editable?: boolean;
}) {
  const [items, setItems] = useState<GoodsItem[] | null>(null);
  const [undo, setUndo] = useState<{ ids: string[]; name: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const reload = () => api.currentGoods(personId).then(setItems).catch(() => setItems([]));
  const remove = editable ? async (it: GoodsItem) => {
    setErr(null);
    try { const ids = await api.removeGoods([it.id]); setUndo({ ids, name: it.name }); await reload(); }
    catch (e) { setErr((e as Error).message); }
  } : undefined;
  const reorder = editable ? async (ids: string[]) => {
    setErr(null);
    // show the new order right away, then save
    setItems(cur => cur && cur.map(i => (ids.includes(i.id) ? { ...i, sort_order: (ids.indexOf(i.id) + 1) * 10 } : i)));
    try { await api.reorderGoods(ids); } catch (e) { setErr((e as Error).message); await reload(); }
  } : undefined;
  const doUndo = async () => { if (!undo) return; await api.restoreGoods(undo.ids); setUndo(null); await reload(); };
  const undoBar = undo ? <div className="undo-bar small"><span>Removed {undo.name}.</span><button className="link-btn" onClick={doUndo}>Undo</button></div> : null;
  const errBox = err ? <div className="small" style={{ color: 'var(--red, #e66)' }}>{err}</div> : null;
  const autoDay = date ? goodsDayFor(date) : null;
  const [pick, setPick] = useState<'A' | 'B'>('A');
  const day = allDays || !date ? pick : autoDay;
  useEffect(() => { api.currentGoods(personId).then(setItems).catch(() => setItems([])); }, [personId]);
  if (!items) return null;
  const noteBox = note ? <div className="goods-note"><span className="goods-note-label">From Myles:</span>{note}</div> : null;
  if (!items.length) {
    return <div className="card"><h2>{title}</h2>{noteBox}{undoBar}<div className="small muted">Nothing assigned yet.</div></div>;
  }
  // 'any' = every day, so it shows on Day A, Day B and days with no A/B
  const by = (s: GoodsSection, d?: 'A' | 'B' | null) => items.filter(i => i.section === s && (d === undefined || i.day === d || i.day === 'any')).sort((a, b) => a.sort_order - b.sort_order);
  const hasDays = items.some(i => i.day === 'A' || i.day === 'B');
  return (
    <div className="card" style={{ gap: 6 }}>
      <div className="row">
        <h2>{title}</h2>
        {hasDays && (allDays || !date ? (
          <div style={{ display: 'flex', gap: 6 }}>
            {(['A', 'B'] as const).map(d => (
              <button key={d} className={`toggle ${pick === d ? 'on' : ''}`} style={{ height: 30 }} onClick={() => setPick(d)}>Day {d}</button>
            ))}
          </div>
        ) : <span className="pill-soft">{day ? `Day ${day} correctives` : 'No correctives today'}</span>)}
      </div>
      {noteBox}
      {undoBar}{errBox}
      {DAY_SECTIONS.map(s => <Section key={s} title={GOODS_LABELS[s]} items={by(s, day ?? null)} onRemove={remove} onReorder={reorder} />)}
      {ANY_SECTIONS.filter(s => !plyos || !s.endsWith('_plyos') || (plyos === 'full') || (plyos === 'half' && s === 'half_plyos'))
        .map(s => <Section key={s} title={GOODS_LABELS[s]} items={by(s)} onRemove={remove} onReorder={reorder} />)}
      {plyos === 'none' && items.some(i => i.section.endsWith('_plyos')) && <div className="small muted">No plyos today: it's an off day for your arm.</div>}
      {plyos === 'half' && items.some(i => i.section === 'full_plyos') && <div className="small muted">Half plyos today. Full plyos come back on your bigger throwing days.</div>}
    </div>
  );
}
