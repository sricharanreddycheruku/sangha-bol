import type { Group, Lang } from '../ledger';
import { gs } from '../features/groupStrings';

/** Reducing balance (unset) or flat interest. Locked once meetings exist, since the setup fingerprint covers it. */
export function InterestPick(p: { value: Group['interest']; onChange(v: Group['interest']): void; lang: Lang; locked?: boolean }) {
  const pick = (v: Group['interest'], key: 'intReducing' | 'intFlat') => (
    <button type="button" className={'mini' + (p.value === v ? ' on' : '')} aria-pressed={p.value === v} disabled={p.locked} onClick={() => p.onChange(v)}>{gs(key, p.lang)}</button>
  );
  return (
    <>
      <div className="lbl">{gs('intMethod', p.lang)}</div>
      <div className="presetchips" role="group" aria-label={gs('intMethod', p.lang)}>
        {pick(undefined, 'intReducing')}
        {pick('flat', 'intFlat')}
      </div>
      <p className="muted">{gs(p.locked ? 'intLocked' : 'intHint', p.lang)}</p>
    </>
  );
}
