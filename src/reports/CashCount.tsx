import { useState } from 'react';
import { t, inr, type LabelKey } from '../i18n';
import type { Ctx } from '../app/ctx';
import { Keypad } from '../app/ui';
import { reconcile, type CashCheck, type CauseField } from './reconcile';
import { rt } from './strings';
import type { Lang } from '../ledger';

const FIELD: Record<Exclude<CauseField, 'due'>, LabelKey> = { savings: 'savings', principal: 'principal', interest: 'interest', fine: 'fines', loan: 'loansGiven' };

export function statusLine(r: CashCheck, lang: Lang) {
  if (r.status === 'match') return `₹${inr(r.counted)}: ${rt('cashMatch', lang)}`;
  return `₹${inr(Math.abs(r.diff))} ${rt(r.status === 'short' ? 'cashShort' : 'cashExtra', lang)}`;
}

/** The secretary counts the box at close; the gap is named from this meeting's own entries. */
export default function CashCount({ ctx, counted, onCount }: { ctx: Ctx; counted: number | null; onCount(n: number): void }) {
  const { lang, group, meeting, members } = ctx;
  const [pad, setPad] = useState(false);
  const [val, setVal] = useState('');
  const r = counted === null ? null : reconcile(group, meeting!, members, counted);
  const name = (id: string) => group.members.find((m) => m.id === id)?.name ?? id;
  return (
    <div className="cashcount" role="group" aria-label={rt('cashCount', lang)}>
      <div className="sidehead"><span>🧮 {rt('cashCount', lang)}</span></div>
      {!r && <p className="muted">{rt('countHint', lang)}</p>}
      {r && (
        <div aria-live="polite">
          <div className={'ccstatus ' + r.status}>{statusLine(r, lang)}</div>
          {r.status !== 'match' && <p className="muted">{rt('bookSays', lang)} ₹{inr(r.expected)}, {rt('cashCount', lang)} ₹{inr(r.counted)}</p>}
          {r.status !== 'match' && (r.causes.length > 0 ? (
            <><p className="muted">{rt('likely', lang)}:</p><ul className="causes">{r.causes.slice(0, 4).map((c, i) => (
              <li key={i}><b>{name(c.member)}</b>, {c.field === 'due' ? rt('dueWord', lang) : t(FIELD[c.field], lang)} ₹{inr(c.amount)}: {rt(c.kind === 'zero' ? 'causeZero' : c.kind === 'twice' ? 'causeTwice' : 'causeUnsaid', lang)}</li>
            ))}</ul></>
          ) : <p className="muted">{rt('causeNone', lang)}</p>)}
        </div>
      )}
      {pad ? (
        <Keypad lang={lang} value={val} onChange={setVal} onOk={() => { if (val) onCount(Number(val)); setPad(false); setVal(''); }} />
      ) : (
        <button type="button" className="mini" onClick={() => setPad(true)}><span aria-hidden="true">🔢</span> {rt('countBtn', lang)}</button>
      )}
    </div>
  );
}
