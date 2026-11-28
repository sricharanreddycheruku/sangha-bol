import type { Entry, MeetingView, TurnValues } from '../ledger';
import { t, say, inr } from '../i18n';
import type { Ctx } from '../app/ctx';
import { Empty } from '../app/ui';
import { receiptCode } from '../reports/receipts';
import { str } from './strings';
import { receiptLine, waLink, openWa } from '../reports/minutes';

/** One member: savings total, loan left and every meeting's entries. */
export default function Passbook({ ctx, meetings, id, onBack }: { ctx: Ctx; meetings: MeetingView[]; id: string; onBack(): void }) {
  const { group, lang, members, log } = ctx;
  const m = group.members.find((x) => x.id === id)!;
  const s = members[id];
  const read = () => ctx.speakT(say.balance(m.name, s.savingsTotal, s.loanOutstanding));
  const last = meetings.filter((x) => x.turns[id]).map((x) => ({ date: x.date, turn: x.turns[id], M: x })).at(-1);
  // every meeting: payment turns (with fines), replaced turns struck out, and loans given
  const rows = meetings.flatMap((x) => {
    const row = (e: Entry, old: boolean) => { const v = e.values as unknown as TurnValues; return <tr key={e.id} className={old ? 'struck'
      : ''}><td>{x.date}</td><td>{inr(v.savings)}</td><td>{inr(v.principal)}</td><td>{inr(v.interest)}</td><td>{v.fine ? inr(v.fine) : ''}</td><td><code>{receiptCode(e)}</code>{e.values.via === 'ai' && <span className="tag tg-ai" title={str('aiTag', lang)}>AI</span>}</td></tr>; };
    const mine = log.filter((e) => e.type === 'turn' && e.member === id && e.meetingId === x.id);
    const replaced = new Set(mine.map((e) => e.corrects));
    const loans = x.loans.filter((e) => e.member === id && e.values.decision === 'given').map((e) => (
      <tr key={e.id} className="loanrow"><td>{x.date}</td><td colSpan={4}>🏦 {str('loanGiven', lang, { amt: inr(Number(e.values.amount)), months: Number(e.values.months) })}</td><td><code>{receiptCode(e)}</code>{e.values.via === 'ai' && <span className="tag tg-ai" title={str('aiTag', lang)}>AI</span>}</td></tr>));
    const refused = x.loans.filter((e) => e.member === id && (e.values.decision === 'refused' || e.values.decision === 'next_month')).map((e) => (
      <tr key={e.id} className="loanrow"><td>{x.date}</td><td colSpan={4}>🏦 {str(e.values.decision === 'next_month' ? 'loanDeferredRow' : 'loanRefusedRow', lang, { amt: inr(Number(e.values.amount)), months: Number(e.values.months) })}</td><td><code>{receiptCode(e)}</code>{e.values.via === 'ai' && <span className="tag tg-ai" title={str('aiTag', lang)}>AI</span>}</td></tr>));
    return [...mine.filter((e) => replaced.has(e.id)).map((e) => row(e, true)), ...(x.turns[id] ? [row(x.turns[id], false)] : []), ...loans, ...refused];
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
      {last && <div className="card"><div className="lbl">🧾 {str('receiptLatest', lang)} ({last.date})</div><div className="num"><code>{receiptCode(last.turn)}</code></div>
        <button className="secondary" onClick={() => openWa(waLink([receiptLine(group, last.M, id, lang)]))}>💬 {str('whatsapp', lang)}</button></div>}
      <button className="talk" onClick={read}><span className="mic">▶</span><span>{t('play', lang)}</span></button>
      <h2>{str('history', lang)}</h2>
      {rows.length === 0 ? <Empty icon="📒" text={str('noTurns', lang)} /> : (
        <table className="mtable">
          <thead><tr><th title={str('hist', lang)}>📅</th><th title={t('savings', lang)}>💰</th><th title={str('principalCol', lang)}>🏦</th><th title={t('interest', lang)}>%</th><th title={t('fine', lang)}>⚠</th><th title={str('receiptLatest', lang)}>🧾</th></tr></thead>
          <tbody>{rows}</tbody>
        </table>
      )}
      {log.some((e) => e.member === id && e.type === 'turn' && e.corrects) && <div className="muted">✎ {t('corrected', lang)}</div>}
    </section>
  );
}
