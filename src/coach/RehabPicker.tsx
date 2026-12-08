import { useMemo } from 'react';
import { pickable, type Exercise } from '../lib/types';

/**
 * Rehab option: type to search the Library (gets its video), or type anything else (text only).
 * Returns the text plus the Library id when the name matches.
 */
export function RehabPicker({ value, onChange, library, id }: {
  value: string; onChange: (v: string) => void; library: Exercise[]; id: string;
}) {
  const match = useRehabMatch(value, library);
  return (
    <label className="field">Rehab option (optional)
      <input className="input" list={id} value={value} onChange={e => onChange(e.target.value)} placeholder="Search the Library, or type it out" />
      <datalist id={id}>{library.filter(pickable).map(l => <option key={l.id} value={l.name} />)}</datalist>
      {value.trim() && (
        <span className="small" style={{ color: match ? 'var(--green-text)' : 'var(--muted)' }}>
          {match ? (match.video_url ? '✓ From the Library, athletes get its video' : '✓ From the Library (no video yet)') : 'Typed in: no video. Pick from the list to add one.'}
        </span>
      )}
    </label>
  );
}

export function useRehabMatch(value: string, library: Exercise[]) {
  const byName = useMemo(() => new Map(library.map(l => [l.name.toLowerCase(), l])), [library]);
  const v = value.trim().replace(/^rehab\s*=\s*/i, '').toLowerCase();
  return v ? byName.get(v) ?? null : null;
}
