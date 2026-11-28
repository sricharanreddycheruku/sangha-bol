import { useMemo } from 'react';
import { dueValues, expectedFor, openingState, paymentLocked, type TurnValues } from '../ledger';
import type { Ctx } from '../app/ctx';
import { inr, t, type LabelKey } from '../i18n';
import { str, strT, type StrKey } from '../screens/strings';
import { cashReview, type CashRow, type CashField, type CashHypothesis } from './cash-review.mjs';

const fields: (keyof TurnValues)[] = ['savings', 'principal', 'interest', 'fine'];
const labels: Record<CashField, LabelKey> = { savings: 'savings', principal: 'principal', interest: 'interest', fine: 'fine', loan: 'loansGiven' };
const kinds: Record<CashHypothesis['kind'], StrKey> = {
  due: 'cashReviewDue', missing: 'cashReviewMissing', extraZero: 'cashReviewZero',
  missingZero: 'cashReviewZero', swapped: 'cashReviewDigits', notPaid: 'cashReviewNoCash'
};

export default function CashReview({ ctx, difference, disabled }: { ctx: Ctx; difference: number; disabled: boolean }) {
  const { group, log, meeting, lang } = ctx;
  const M = meeting!;
  const result = useMemo(() => {
    const opening = openingState(group, log, M.id);
    const rows: CashRow[] = [];
    for (const member of group.members) {
      const turn = M.turns[member.id];
      // Do not infer that an absent or unmarked member actually paid anything.
      if (!turn && M.attendance[member.id] !== 'present') continue;
      const due = dueValues(expectedFor(group, opening[member.id]));
      for (const field of fields) rows.push({
        key: JSON.stringify([member.id, field]), member: member.id, field,
        recorded: turn ? Number(turn.values[field]) : 0, due: due[field], sign: 1, missing: !turn
      });
    }
    for (const loan of M.loans) if (loan.member && loan.values.decision === 'given')
      rows.push({ key: JSON.stringify(['loan', loan.id]), member: loan.member, field: 'loan', recorded: Number(loan.values.amount), sign: -1 });
    return cashReview(rows, difference);
  }, [group, log, M, difference]);
  const name = (id: string) => group.members.find(m => m.id === id)?.name ?? id;
  const describe = (item: CashHypothesis, l = lang) => str('cashReviewLine', l, {
    name: name(item.member), field: t(labels[item.field], l), from: inr(item.recorded), to: inr(item.suggested), reason: str(kinds[item.kind], l)
  });
  const review = (item: CashHypothesis) => {
    if (disabled || item.field === 'loan' || paymentLocked(M, item.member)) return;
    const index = group.members.filter(m => M.attendance[m.id] === 'present').findIndex(m => m.id === item.member);
    if (index >= 0) { ctx.stopMic(); ctx.setSession({ meetingId: M.id, step: 'turns', index }); ctx.go('turn'); }
  };
  return <section className="note" aria-label={str('cashReviewTitle', lang)}>
    <h3>{str('cashReviewTitle', lang)}</h3>
    <p>{str('cashReviewHint', lang)}</p>
    {result.matches.length ? <>
      <button type="button" className="mini" disabled={disabled} onClick={() => {
        ctx.speakT({ te: result.matches[0].map(item => describe(item, 'te')).join('. '), hi: result.matches[0].map(item => describe(item, 'hi')).join('. '), en: result.matches[0].map(item => describe(item, 'en')).join('. ') });
      }}>🔊 {str('cashReviewHear', lang)}</button>
      <ol>{result.matches.map((match, i) => <li key={i}>
        {match.map(item => <div key={item.key}>
          {describe(item)}
          {item.field !== 'loan' && M.attendance[item.member] === 'present' && !paymentLocked(M, item.member)
            ? <button type="button" className="mini" disabled={disabled} onClick={() => review(item)}>{str('reviewPayments', lang)}</button>
            : <small> {str('cashReviewManual', lang)}</small>}
        </div>)}
      </li>)}</ol>
    </> : <p>{str('cashReviewNone', lang)}</p>}
    {result.limited && <p className="muted">{str('cashReviewLimited', lang)}</p>}
    <p className="muted">{strT('cashReviewRecount')[lang]}</p>
  </section>;
}
