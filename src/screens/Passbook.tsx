import { useEffect, useState } from 'react';
import { expectedFor, type Entry, type MeetingView, type TurnValues } from '../ledger';
import { t, say, inr } from '../i18n';
import type { Ctx } from '../app/ctx';
import { Empty } from '../app/ui';
import { receiptCode } from '../reports/receipts';
import { loanBook } from '../reports/loans';
import { rt } from '../reports/strings';
import { str } from './strings';
import { receiptLine, waLink, openWa } from '../reports/minutes';

/** One member: savings total, loan left, next due and every meeting's entries. */
export default function Passbook({ ctx, meetings, id, chainOk = true, onBack, onSelect, onCheckReceipt }: {
  ctx: Ctx; meetings: MeetingView[]; id: string; chainOk?: boolean; onBack(): void;
  onSelect?(id: string): void; onCheckReceipt?(code: string): void;
}) {
  const { group, lang, members, log } = ctx;
  const idx = group.members.findIndex((x) => x.id === id);
  const m = group.members[idx] ?? group.members[0];
  const s = members[m.id];
  const exp = expectedFor(group, s);
  const [copied, setCopied] = useState(false);
  useEffect(() => { setCopied(false); }, [id]);
  const prevM = group.members.length > 1 ? group.members[(idx - 1 + group.members.length) % group.members.length] : null;
  const nextM = group.members.length > 1 ? group.members[(idx + 1) % group.members.length] : null;
  const read = () => ctx.speakT(say.balance(m.name, s.savingsTotal, s.loanOutstanding));
  const last = meetings.filter((x) => x.turns[m.id]).map((x) => ({ date: x.date, turn: x.turns[m.id], M: x })).at(-1);
  const activeLoan = loanBook(group, log).find((r) => r.memberId === m.id && r.status === 'active');
  const loanPct = activeLoan && activeLoan.principal > 0 ? Math.min(100, Math.round((activeLoan.paid / activeLoan.principal) * 100)) : 0;
  const totalDue = exp.savings + exp.instalment + exp.interest;

  const copyCode = async (code: string) => {
    try { await navigator.clipboard?.writeText(code); } catch { /* clipboard unavailable */ }
    setCopied(true);
  };

  // every meeting: payment turns (with fines), replaced turns struck out, and loans given
  const rows = meetings.flatMap((x) => {
    const row = (e: Entry, old: boolean) => {
      const v = e.values as unknown as TurnValues & { flags?: string[] };
      const flags = v.flags ?? [];
      const isShort = !old && flags.some((f) => f === 'savings_short' || f === 'instalment_short');
      const isMissed = !old && flags.includes('instalment_missed');
      return (
        <tr key={e.id} className={old ? 'struck' : isShort || isMissed ? 'shortrow' : ''}>
          <td>{x.date}</td>
          <td>{inr(v.savings)}</td>
          <td>{inr(v.principal)}</td>
          <td>{inr(v.interest)}</td>
          <td>{v.fine ? inr(v.fine) : '-'}</td>
          <td>
            <code>{receiptCode(e)}</code>
            {e.values.via === 'ai' && <span className="tag tg-ai" title={str('aiTag', lang)}>AI</span>}
            {isMissed && <span className="tag tg-warn">{rt('missedTag', lang)}</span>}
            {!isMissed && isShort && <span className="tag tg-warn">{rt('shortTag', lang)}</span>}
          </td>
        </tr>
      );
    };
    const mine = log.filter((e) => e.type === 'turn' && e.member === m.id && e.meetingId === x.id);
    const replaced = new Set(mine.map((e) => e.corrects));
    const loans = x.loans.filter((e) => e.member === m.id && e.values.decision === 'given').map((e) => (
      <tr key={e.id} className="loanrow"><td>{x.date}</td><td colSpan={4}>🏦 {str('loanGiven', lang, { amt: inr(Number(e.values.amount)), months: Number(e.values.months) })}</td><td><code>{receiptCode(e)}</code>{e.values.via === 'ai' && <span className="tag tg-ai" title={str('aiTag', lang)}>AI</span>}</td></tr>));
    const refused = x.loans.filter((e) => e.member === m.id && e.values.decision === 'refused').map((e) => (
      <tr key={e.id} className="loanrow"><td>{x.date}</td><td colSpan={4}>🏦 {str('loanRefusedRow', lang, { amt: inr(Number(e.values.amount)), months: Number(e.values.months) })}</td><td><code>{receiptCode(e)}</code>{e.values.via === 'ai' && <span className="tag tg-ai" title={str('aiTag', lang)}>AI</span>}</td></tr>));
    return [...mine.filter((e) => replaced.has(e.id)).map((e) => row(e, true)), ...(x.turns[m.id] ? [row(x.turns[m.id], false)] : []), ...loans, ...refused];
  });

  return (
    <section className="pb">
      <div className="innav">
        <button className="back" aria-label={t('records', lang)} onClick={onBack}>← {t('records', lang)}</button>
        {onSelect && prevM && nextM && (
          <div className="pbnav">
            <button className="mini" aria-label={`${rt('back', lang)}: ${prevM.name}`} onClick={() => { setCopied(false); onSelect(prevM.id); }}>← {prevM.name}</button>
            <select className="pbsel" aria-label={rt('pickMember', lang)} value={m.id} onChange={(e) => { setCopied(false); onSelect(e.target.value); }}>
              {group.members.map((gm, gi) => <option key={gm.id} value={gm.id}>{gm.name} ({gi + 1}/{group.members.length})</option>)}
            </select>
            <button className="mini" aria-label={`${str('fwd', lang)}: ${nextM.name}`} onClick={() => { setCopied(false); onSelect(nextM.id); }}>{nextM.name} →</button>
          </div>
        )}
      </div>
      <h1><span aria-hidden="true">📗</span> {t('passbook', lang)}</h1>
      <div className="muted pbgroup">{group.name}</div>
      <div className="bigname">{m.name}</div>
      <div className="grid2">
        <div className="card"><div className="lbl">💰 {t('savingsTotal', lang)}</div><div className="num xl">₹{inr(s.savingsTotal)}</div></div>
        <div className="card">
          <div className="lbl">🏦 {t('loanLeft', lang)}</div>
          <div className="num xl">₹{inr(s.loanOutstanding)}</div>
          {activeLoan && (
            <>
              <div className="pbsub">{rt('colPaid', lang)} ₹{inr(activeLoan.paid)} / ₹{inr(activeLoan.principal)}</div>
              <span className="pbtrack" aria-hidden="true"><i style={{ width: loanPct + '%' }} /></span>
            </>
          )}
        </div>
      </div>
      <div className="card duecard">
        <div className="lbl">📅 {rt('dueNext', lang)}</div>
        <div className="duegrid">
          <span>{t('savings', lang)}: <b>₹{inr(exp.savings)}</b></span>
          {s.loanOutstanding > 0 ? (
            <>
              <span>{t('instalment', lang)}: <b>₹{inr(exp.instalment)}</b></span>
              <span>{t('interest', lang)}: <b>₹{inr(exp.interest)}</b></span>
            </>
          ) : (
            <span className="muted">{rt('noLoanDue', lang)}</span>
          )}
        </div>
        <div className="duetot">{rt('dueTotal', lang)}: <b>₹{inr(totalDue)}</b></div>
      </div>
      <div className="row wrap noprint">
        <button className="secondary" aria-label={rt('listenBalance', lang)} onClick={read}>
          <span aria-hidden="true">🔊 ▶</span> {rt('listenBalance', lang)}
        </button>
        <button type="button" className="mini" aria-label={rt('printPassbook', lang)} onClick={() => window.print()}>
          <span aria-hidden="true">🖨</span> {rt('printPassbook', lang)}
        </button>
      </div>
      {last && (
        <div className="card">
          <div className="lbl">🧾 {str('receiptLatest', lang)} <span className="nowrap">({last.date})</span></div>
          <div className="rcbig"><code>{receiptCode(last.turn)}</code></div>
          <p className="muted rchint">{rt('receiptUseHint', lang)}</p>
          <div className="row wrap noprint">
            <button className={'mini' + (copied ? ' on' : '')}
              aria-label={`${rt(copied ? 'copied' : 'copyCode', lang)} ${receiptCode(last.turn)}`}
              onClick={() => copyCode(receiptCode(last.turn))}>
              {copied ? '✓ ' + rt('copied', lang) : '📋 ' + rt('copyCode', lang)}
            </button>
            {onCheckReceipt && (
              <button className="primary rccheckbtn" aria-label={rt('checkThisReceipt', lang)} onClick={() => onCheckReceipt(receiptCode(last.turn))}>
                🧾 {rt('checkThisReceipt', lang)}
              </button>
            )}
          </div>
          <button className="secondary noprint" aria-label={str('whatsapp', lang)} onClick={() => openWa(waLink([receiptLine(group, last.M, m.id, lang)]))}>
            <span aria-hidden="true">💬</span> {str('whatsapp', lang)}
          </button>
        </div>
      )}
      <h2>{str('history', lang)}</h2>
      {rows.length === 0 ? <Empty icon="📒" text={rt('noEntriesYet', lang)} /> : (
        <div className="rp-scroll">
          <table className="mtable pbtable">
            <thead>
              <tr>
                <th>{str('hist', lang)}</th>
                <th>{t('savings', lang)}</th>
                <th>{str('principalCol', lang)}</th>
                <th>{t('interest', lang)}</th>
                <th>{rt('colFine', lang)}</th>
                <th>{rt('colReceipt', lang)}</th>
              </tr>
            </thead>
            <tbody>{rows}</tbody>
          </table>
        </div>
      )}
      {log.some((e) => e.member === m.id && e.type === 'turn' && e.corrects) && <div className="muted">✎ {t('corrected', lang)}</div>}
      <div className="printonly pbfoot">
        {group.name} · {m.name} · {rt(chainOk ? 'chainOk' : 'chainBad', lang)}
      </div>
    </section>
  );
}
