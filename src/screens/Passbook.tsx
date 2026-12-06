import { useEffect, useState } from 'react';
import { aloud } from '../app/prefs';
import { expectedFor, csvCell, sourceOf, SOURCE_KEY, type Entry, type MeetingView, type TurnValues } from '../ledger';
import { ui } from '../app/uiStrings';
import { t, say, inr } from '../i18n';
import type { Ctx } from '../app/ctx';
import { Empty } from '../app/ui';
import { Icon } from '../app/icons';
import { receiptCode } from '../reports/receipts';
import { loanBook } from '../reports/loans';
import { printDoc } from '../features/PrintSheet';
import { passbookDoc } from '../reports/printDocs';
import { memberStatement } from '../reports/member-statement.mjs';
import { rt } from '../reports/strings';
import { str } from './strings';
import { ev } from '../features/eventStrings';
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
  const read = () => ctx.speakT(aloud(say.balance(m.name, s.savingsTotal, s.loanOutstanding)));
  const last = meetings.filter((x) => x.turns[m.id]).map((x) => ({ date: x.date, turn: x.turns[m.id], M: x })).at(-1);
  const activeLoan = loanBook(group, log).find((r) => r.memberId === m.id && r.status === 'active');
  const loanPct = activeLoan && activeLoan.principal > 0 ? Math.min(100, Math.round((activeLoan.paid / activeLoan.principal) * 100)) : 0;
  const totalDue = exp.savings + exp.instalment + exp.interest;

  // her statement is rebuilt from the log and offered only when it matches the replay and the records are intact
  const statement = chainOk ? memberStatement(group, log, m.id, s) : null;
  const saveStatement = () => {
    if (!statement) return;
    const lines: unknown[][] = [
      ['group', group.name], ['member', m.name], ['sample_data', group.sample ? 'yes' : 'no'],
      ['opening_savings', statement.openingSavings], ['opening_loan', statement.openingLoan], [],
      ['date', 'activity', 'savings', 'principal_recorded', 'principal_applied', 'interest', 'fine', 'loan_given', 'months', 'instalment', 'savings_balance', 'loan_balance', 'receipt_code', 'corrects_receipt_code', 'meeting_closed', 'exit_payout'],
      ...statement.rows.map((r) => [r.date, r.kind, r.savings, r.principalRecorded, r.principalApplied, r.interest, r.fine, r.loanGiven, r.months || '', r.instalment || '',
        r.savingsBalance, r.loanBalance, receiptCode(r.entry), r.replacedEntry ? receiptCode(r.replacedEntry) : '', r.closed ? 'yes' : 'no', r.kind === 'exit' ? r.payout ?? 0 : '']),
      [], ['closing_savings', statement.closingSavings], ['closing_loan', statement.closingLoan],
      ['ledger_head', statement.sourceHead ?? ''], ['ledger_entries', statement.entryCount],
    ];
    const name = (group.name + '_' + m.name + '_statement').replace(/[^\p{L}\p{N}_-]+/gu, '_') + '.csv';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + lines.map((r) => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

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
            <span className={'tag src-' + sourceOf(e, group.sample)} title={e.values.via === 'ai' ? str('aiTag', lang) : undefined}>{ui(SOURCE_KEY[sourceOf(e, group.sample)], lang)}</span>
            {isMissed && <span className="tag tg-warn">{rt('missedTag', lang)}</span>}
            {!isMissed && isShort && <span className="tag tg-warn">{rt('shortTag', lang)}</span>}
          </td>
        </tr>
      );
    };
    const mine = log.filter((e) => e.type === 'turn' && e.member === m.id && e.meetingId === x.id);
    const replaced = new Set(mine.map((e) => e.corrects));
    const loans = x.loans.filter((e) => e.member === m.id && e.values.decision === 'given').map((e) => (
      <tr key={e.id} className="loanrow"><td>{x.date}</td><td colSpan={4}>{str('loanGiven', lang, { amt: inr(Number(e.values.amount)), months: Number(e.values.months) })}</td><td><code>{receiptCode(e)}</code>{e.values.via === 'ai' && <span className="tag tg-ai" title={str('aiTag', lang)}>AI</span>}</td></tr>));
    const refused = x.loans.filter((e) => e.member === m.id && e.values.decision === 'refused').map((e) => (
      <tr key={e.id} className="loanrow"><td>{x.date}</td><td colSpan={4}>{str('loanRefusedRow', lang, { amt: inr(Number(e.values.amount)), months: Number(e.values.months) })}</td><td><code>{receiptCode(e)}</code>{e.values.via === 'ai' && <span className="tag tg-ai" title={str('aiTag', lang)}>AI</span>}</td></tr>));
    const exit = x.exits?.[m.id];
    const left = exit === undefined ? [] : [<tr key={'exit' + x.id} className="loanrow"><td>{x.date}</td><td colSpan={5}>{ev('exitTag', lang)} · ₹{inr(exit)}</td></tr>];
    return [...mine.filter((e) => replaced.has(e.id)).map((e) => row(e, true)), ...(x.turns[m.id] ? [row(x.turns[m.id], false)] : []), ...loans, ...refused, ...left];
  });

  return (
    <section className="pb">
      <div className="innav">
        <button className="back" aria-label={t('records', lang)} onClick={onBack}><Icon name="back" size={18} /> {t('records', lang)}</button>
        {onSelect && prevM && nextM && (
          <div className="pbnav">
            <button className="mini" aria-label={`${rt('back', lang)}: ${prevM.name}`} onClick={() => { setCopied(false); onSelect(prevM.id); }}><Icon name="back" size={16} /> {prevM.name}</button>
            <select className="pbsel" aria-label={rt('pickMember', lang)} value={m.id} onChange={(e) => { setCopied(false); onSelect(e.target.value); }}>
              {group.members.map((gm, gi) => <option key={gm.id} value={gm.id}>{gm.name} ({gi + 1}/{group.members.length})</option>)}
            </select>
            <button className="mini" aria-label={`${str('fwd', lang)}: ${nextM.name}`} onClick={() => { setCopied(false); onSelect(nextM.id); }}>{nextM.name} <Icon name="fwd" size={16} /></button>
          </div>
        )}
      </div>
      <h1>{t('passbook', lang)}</h1>
      <div className="muted pbgroup">{group.name}</div>
      <div className="bigname">{m.name}</div>
      <div className="grid2">
        <div className="card"><div className="lbl">{t('savingsTotal', lang)}</div><div className="num xl">₹{inr(s.savingsTotal)}</div></div>
        <div className="card">
          <div className="lbl">{t('loanLeft', lang)}</div>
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
        <div className="lbl">{rt('dueNext', lang)}</div>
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
          <Icon name="speaker" /> {rt('listenBalance', lang)}
        </button>
        <button type="button" className="mini" aria-label={rt('printPassbook', lang)} onClick={() => { const d = passbookDoc(group, log, m.id, lang); if (d) printDoc(d, lang); else window.print(); }}>
          <Icon name="print" /> {rt('printPassbook', lang)}
        </button>
        {statement && (
          <button type="button" className="mini" aria-label={rt('statementCsv', lang)} onClick={saveStatement}>
            <Icon name="download" /> {rt('statementCsv', lang)}
          </button>
        )}
      </div>
      {last && (
        <div className="card">
          <div className="lbl">{str('receiptLatest', lang)} <span className="nowrap">({last.date})</span></div>
          <div className="rcbig"><code>{receiptCode(last.turn)}</code></div>
          <p className="muted rchint">{rt('receiptUseHint', lang)}</p>
          <div className="row wrap noprint">
            <button className={'mini' + (copied ? ' on' : '')}
              aria-label={`${rt(copied ? 'copied' : 'copyCode', lang)} ${receiptCode(last.turn)}`}
              onClick={() => copyCode(receiptCode(last.turn))}>
              {copied ? <><Icon name="check" size={16} /> {rt('copied', lang)}</> : <><Icon name="copy" size={16} /> {rt('copyCode', lang)}</>}
            </button>
            {onCheckReceipt && (
              <button className="primary rccheckbtn" aria-label={rt('checkThisReceipt', lang)} onClick={() => onCheckReceipt(receiptCode(last.turn))}>
                <Icon name="receipt" /> {rt('checkThisReceipt', lang)}
              </button>
            )}
          </div>
          <button className="secondary noprint" aria-label={str('whatsapp', lang)} onClick={() => openWa(waLink([receiptLine(group, last.M, m.id, lang)]))}>
            <Icon name="chat" /> {str('whatsapp', lang)}
          </button>
        </div>
      )}
      <h2>{str('history', lang)}</h2>
      {statement && (
        // the printed page: words in every heading, Indian digit groups, one row per meeting entry with both balances
        <table className="printonly pbptable">
          <thead>
            <tr>
              <th>{str('hist', lang)}</th><th>{t('savings', lang)}</th><th>{t('instalment', lang)}</th><th>{t('interest', lang)}</th>
              <th>{t('fine', lang)}</th><th>{t('loanLeft', lang)}</th><th>{t('pbBalance', lang)}</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>{t('pbOpening', lang)}</td><td /><td /><td /><td /><td>{inr(statement.openingLoan)}</td><td>{inr(statement.openingSavings)}</td></tr>
            {statement.rows.filter((r) => r.kind === 'payment' || r.loanGiven > 0).map((r) => r.kind === 'loan' ? (
              <tr key={r.entry.id}><td>{r.date}</td><td colSpan={4}>{t('pbLoanGiven', lang)} {inr(r.loanGiven)} · {r.months} {t('months', lang)}</td>
                <td>{inr(r.loanBalance)}</td><td>{inr(r.savingsBalance)}</td></tr>
            ) : (
              <tr key={r.entry.id}><td>{r.date}</td><td>{inr(r.savings)}</td><td>{inr(r.principalRecorded)}</td><td>{inr(r.interest)}</td>
                <td>{inr(r.fine)}</td><td>{inr(r.loanBalance)}</td><td>{inr(r.savingsBalance)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      {rows.length === 0 ? <Empty icon="book" text={rt('noEntriesYet', lang)} /> : (
        <div className={'rp-scroll' + (statement ? ' noprint' : '')}>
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
      {log.some((e) => e.member === m.id && e.type === 'turn' && e.corrects) && <div className="muted"><Icon name="edit" size={14} /> {t('corrected', lang)}</div>}
      <div className="printonly pbfoot">
        {group.name} · {m.name} · {rt(chainOk ? 'chainOk' : 'chainBad', lang)} · {t('printedOn', lang)} {new Date().toLocaleDateString('en-IN')}
      </div>
    </section>
  );
}
