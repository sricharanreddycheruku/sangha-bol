import type { Lang } from '../ledger';
import { QUORUM_CHOICES } from '../loanRules';
import { ev } from '../features/eventStrings';

const label = (q: number | undefined) => (q === 50 ? 'quorumHalf' : q === 60 ? 'quorum60' : q === 75 ? 'quorum75' : q === 100 ? 'quorumAll' : 'quorumTwoThirds');

/** The group's loan quorum: how many members must be present before a loan is voted. Unset is two thirds. */
export function QuorumPick(p: { value: number | undefined; onChange(q: number | undefined): void; lang: Lang; id?: string }) {
  const id = p.id ?? 'quorum';
  return (
    <>
      <label className="lbl" htmlFor={id}>{ev('quorumLabel', p.lang)}</label>
      <select id={id} className="field" value={p.value ?? ''} onChange={(e) => p.onChange(e.target.value ? Number(e.target.value) : undefined)}>
        {QUORUM_CHOICES.map((q) => <option key={q ?? 'd'} value={q ?? ''}>{ev(label(q), p.lang)}</option>)}
      </select>
      <p className="muted">{ev('quorumHint', p.lang)}</p>
    </>
  );
}
