import type { Entry, MeetingView, TurnValues } from '../ledger';
import { t, say, inr } from '../i18n';
import type { Ctx } from '../app/ctx';
import { Empty } from '../app/ui';
import { receiptCode } from '../reports/receipts';
import { str } from './strings';

/** One member: savings total, loan left and the last 6 meetings. */
export default function Passbook({ ctx, meetings, id, onBack }: { ctx: Ctx; meetings: MeetingView[]; id: string; onBack(): void }) {
  const { group, lang, members, log } = ctx;
  const m = group.members.find((x) => x.id === id)!;
  const s = members[id];
  const read = () => ctx.speakT(say.balance(m.name, s.savingsTotal, s.loanOutstanding));
  const last = meetings.filter((x) => x.turns[id]).map((x) => ({ date: x.date, turn: x.turns[id] })).at(-1);
  const rows = meetings.slice(-6).flatMap((x) => {
    const row = (e: Entry, old: boolean) => { const v = e.values as unknown as TurnValues; return <tr key={e.id} className={old ? 'struck'
      : ''}><td>{x.date}</td><td>{inr(v.savings)}</td><td>{inr(v.principal)}</td><td>{inr(v.interest)}</td><td><code>{receiptCode(e)}</code></td></tr>; };
    const mine = log.filter((e) => e.type === 'turn' && e.member === id && e.meetingId === x.id);
    const replaced = new Set(mine.map((e) => e.corrects));
    return [...mine.filter((e) => replaced.has(e.id)).map((e) => row(e, true)), ...(x.turns[id] ? [row(x.turns[id], false)] : [])];
  });
  return (
    <section>
      <button className="back" onClick={onBack}>← {t('records', lang)}</button>
      <h1>📗 {t('passbook', lang)}</h1>
      <div className="bigname">{m.name}</div>
      <div className="grid2">
        <div className="card"><div className="lbl">💰 {t('savingsTotal', lang)}</div><div className="num xl">₹{inr(s.savingsTotal)}</div></div>
        <div className="card"><div className="lbl">🏦 {t('loanLeft', lang)}</div><div className="num xl">₹{inr(s.loanOutstanding)}</div></div>
      </div>
      {last && <div className="card"><div className="lbl">🧾 {str('receiptLatest', lang)} ({last.date})</div><div className="num"><code>{receiptCode(last.turn)}</code></div></div>}
      <button className="talk" onClick={read}><span className="mic">▶</span><span>{t('play', lang)}</span></button>
      <h2>{str('last6', lang)}</h2>
      {rows.length === 0 ? <Empty icon="📒" text={str('noTurns', lang)} /> : (
        <table className="mtable">
          <thead><tr><th>📅</th><th>💰</th><th>📅</th><th>%</th><th>🧾</th></tr></thead>
          <tbody>{rows}</tbody>
        </table>
      )}
      {log.some((e) => e.member === id && e.type === 'turn' && e.corrects) && <div className="muted">✎ {t('corrected', lang)}</div>}
    </section>
  );
}
