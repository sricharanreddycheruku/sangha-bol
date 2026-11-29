import { useState } from 'react';
import { csvCell, type Entry, type MeetingView, type TurnValues } from '../ledger';
import { t, say, inr } from '../i18n';
import { fmtPct } from '../app/setup';
import type { Ctx } from '../app/ctx';
import { Empty } from '../app/ui';
import { receiptCode } from '../reports/receipts';
import { memberStatement } from '../reports/member-statement.mjs';
import { shareText, receiptLine, exactWaLink, openWa } from '../reports/minutes';
import { str } from './strings';
import { rt } from '../reports/strings';
import EvidenceReadback from '../reports/EvidenceReadback';

/** One member: savings total, loan left and every meeting's entries. */
export default function Passbook({ ctx, meetings, id, onBack, chainOk, checking = false }: { ctx: Ctx; meetings: MeetingView[]; id: string; onBack(): void; chainOk: boolean; checking?: boolean }) {
  const { group, lang, members, log } = ctx;
  const m = group.members.find((x) => x.id === id)!;
  const s = members[id];
  const statement = memberStatement(group, log, id, s);
  const exportAllowed = !!statement && chainOk && statement.allMeetingsClosed && !!statement.sourceHead;
  const [shareNotice, setShareNotice] = useState('');
  const statementText = statement ? [
    group.name + ' — ' + str('memberStatement', lang), m.name,
    ...(group.sample ? [str('sampleBanner', lang)] : []),
    str('statementPrivate', lang),
    str('statementOpening', lang) + ': ' + t('savingsTotal', lang) + ' ₹' + inr(statement.openingSavings) + ', ' + t('loanLeft', lang) + ' ₹' + inr(statement.openingLoan),
    ...statement.rows.map(row => [row.date, row.kind === 'payment' ? str('statementPayment', lang) : str('statementLoanGiven', lang),
      t('savings', lang) + ' ₹' + inr(row.savings), t('principal', lang) + ' ₹' + inr(row.principalApplied) + '/' + inr(row.principalRecorded),
      t('interest', lang) + ' ₹' + inr(row.interest), t('fine', lang) + ' ₹' + inr(row.fine),
      row.loanGiven ? str('statementLoanGiven', lang) + ' ₹' + inr(row.loanGiven) + ' (' + row.months + 'm, ₹' + inr(row.instalment) + '/m' + (row.rate === null ? ', ' + str('statementRateUnrecorded', lang) : ', ' + fmtPct(row.rate) + '%') + ')' + (row.vote ? ' · ' + str('loanVoteSummary', lang, { ...row.vote }) : '') + (row.purpose ? ' · ' + row.purpose : '') : '',
      str('statementBalances', lang) + ': ₹' + inr(row.savingsBalance) + ' / ₹' + inr(row.loanBalance), str('statementReceipt', lang) + ' ' + receiptCode(row.entry),
      row.corrected ? str('statementCorrection', lang) + ' ' + (row.replacedEntry ? receiptCode(row.replacedEntry) : row.corrects ?? '') : '', row.vote ? str('loanVoteSummary', lang, { ...row.vote }) + ' · ' + str('statementVoteDisclaimer', lang) : '', row.closed ? str('statementStatusClosed', lang) : str('statementStatusOpen', lang)].filter(Boolean).join(' · ')),
    str('statementClosing', lang) + ': ' + t('savingsTotal', lang) + ' ₹' + inr(statement.closingSavings) + ', ' + t('loanLeft', lang) + ' ₹' + inr(statement.closingLoan),
    str('statementHead', lang) + ': ' + statement.sourceHead
  ].join('\n') : '';
  const statementCsv = () => {
    if (!statement) return '';
    const rows = [
      ['group', group.name], ['member', m.name], ['data_class', group.sample ? 'SAMPLE DATA — NOT REAL' : 'RECORDED GROUP DATA'], ['opening_savings', statement.openingSavings], ['opening_loan', statement.openingLoan], [],
      ['date', 'activity', 'savings', 'principal_recorded', 'principal_applied', 'interest', 'fine', 'loan_disbursed', 'loan_term_months', 'instalment', 'monthly_rate_percent', 'rate_status', 'loan_purpose', 'vote_rule', 'vote_present', 'vote_support', 'vote_oppose', 'vote_abstain', 'vote_capture', 'savings_balance', 'loan_balance', 'receipt_code', 'entry_hash', 'meeting_status', 'correction', 'corrects_entry_id', 'corrects_entry_hash', 'corrects_receipt_code'],
      ...statement.rows.map(row => [row.date, row.kind, row.savings, row.principalRecorded, row.principalApplied, row.interest, row.fine, row.loanGiven, row.months || '', row.instalment || '', row.rate === null ? '' : fmtPct(row.rate), row.rate === null ? 'not stored in this older entry' : '', row.purpose, row.vote?.rule ?? '', row.vote?.present ?? '', row.vote?.support ?? '', row.vote?.oppose ?? '', row.vote?.abstain ?? '', row.vote ? 'secretary-recorded aggregate; no individual voter authentication' : '', row.savingsBalance, row.loanBalance, receiptCode(row.entry), row.entry.hash, row.closed ? 'closed' : 'open', row.corrected ? 'corrected' : 'original', row.corrects ?? '', row.replacedEntry?.hash ?? '', row.replacedEntry ? receiptCode(row.replacedEntry) : '']),
      [], ['closing_savings', statement.closingSavings], ['closing_loan', statement.closingLoan],
      ['total_savings_collected', statement.totals.savings], ['principal_recorded', statement.totals.principalRecorded], ['principal_applied', statement.totals.principalApplied],
      ['interest_collected', statement.totals.interest], ['fines_collected', statement.totals.fine], ['loans_disbursed', statement.totals.loansDisbursed],
      ['source_ledger_head', statement.sourceHead], ['ledger_entries', statement.entryCount]
    ];
    return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n');
  };
  const downloadStatement = () => {
    if (!exportAllowed || !statement) return;
    const filename = (group.name + '_' + m.name + (group.sample ? '_SAMPLE' : '') + '_statement').replace(/[^\p{L}\p{N}_-]+/gu, '_') + '.csv';
    const file = new File([statementCsv()], filename, { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const shareStatement = async () => {
    if (!exportAllowed || !statement) return;
    const result = await shareText(str('memberStatement', lang) + ' — ' + m.name, statementText);
    setShareNotice(result === 'shared' ? str('statementShared', lang) : result === 'copied' ? str('statementCopied', lang) : '');
  };
  const last = meetings.filter((x) => x.turns[id]).map((x) => ({ date: x.date, turn: x.turns[id], M: x })).at(-1);
  const receiptText = last ? receiptLine(group,last.M,id,lang,chainOk) : '';
  const receiptUrl = exactWaLink(receiptText);
  const shareReceipt = async () => {
    if (!chainOk || !last?.M.locked) return;
    if (receiptUrl) { openWa(receiptUrl); return; }
    const result=await shareText(str('receiptLatest',lang),receiptText);
    setShareNotice(result==='shared'?str('statementShared',lang):result==='copied'?str('receiptCopied',lang):str('shareFailed',lang));
  };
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
    <section className="passbook">
      <button className="back" onClick={onBack}>← {t('records', lang)}</button>
      <h1>📗 {t('passbook', lang)}</h1>
      <div className="bigname">{m.name}</div>
      <div className="grid2">
        <div className="card"><div className="lbl">💰 {t('savingsTotal', lang)}</div><div className="num xl">₹{inr(s.savingsTotal)}</div></div>
        <div className="card"><div className="lbl">🏦 {t('loanLeft', lang)}</div><div className="num xl">₹{inr(s.loanOutstanding)}</div></div>
      </div>
      {last && <div className="card"><div className="lbl">🧾 {str('receiptLatest', lang)} ({last.date})</div><div className="num"><code>{receiptCode(last.turn)}</code></div>
        <button className="secondary" disabled={!chainOk || !last.M.locked} onClick={shareReceipt}>💬 {str(receiptUrl ? 'whatsapp' : 'shareFullReceipt', lang)}</button></div>}
      {chainOk && statement && <EvidenceReadback key={(statement.sourceHead ?? 'opening') + ':' + id + ':' + lang + ':' + Number(exportAllowed)} lang={lang} label={rt(exportAllowed ? 'memberListen' : 'memberListenDraft', lang)} text={[
        ...(group.sample ? [str('sampleBanner', lang)] : []),
        ...(!exportAllowed ? [rt('memberBalanceDraft', lang)] : []),
        say.balance(m.name, statement.closingSavings, statement.closingLoan)[lang],
      ].join('. ')} />}
      <h2>{str('memberStatement', lang)}</h2>
      {!statement && <div className="note warn">{str('statementMismatch', lang)}</div>}
      {statement && <>
        <div className="grid2">
          <div className="card"><div className="lbl">{str('statementOpening', lang)} · {t('savingsTotal', lang)}</div><b>₹{inr(statement.openingSavings)}</b><div className="lbl">{t('loanLeft', lang)} · ₹{inr(statement.openingLoan)}</div></div>
          <div className="card"><div className="lbl">{str('statementClosing', lang)} · {t('savingsTotal', lang)}</div><b>₹{inr(statement.closingSavings)}</b><div className="lbl">{t('loanLeft', lang)} · ₹{inr(statement.closingLoan)}</div></div>
        </div>
        <div className="row wrap statement-actions">
          <button className="primary" disabled={!exportAllowed} onClick={downloadStatement}>⬇ {str('statementExport', lang)}</button>
          <button className="secondary" disabled={!exportAllowed} onClick={shareStatement}>📤 {str('statementShare', lang)}</button>
          <button className="secondary" disabled={!exportAllowed} onClick={() => window.print()}>🖨 {str('statementPrint', lang)}</button>
        </div>
        {shareNotice && <p role="status">{shareNotice}</p>}
        {checking ? <p className="muted">{str('shareChecking',lang)}</p> : !chainOk && <p className="note warn">{str('statementUnverified', lang)}</p>}
        {!statement.allMeetingsClosed && <p className="note warn">{str('statementOpenWarning', lang)}</p>}
        {group.sample && <p className="note warn">{str('sampleBanner', lang)}</p>}
        <p className="muted">{str('statementPrivate', lang)}</p>
        {statement.rows.length === 0 && <Empty icon="📒" text={str('statementNoTransactions', lang)} />}
        <div className="rp-scroll"><table className="mtable statement-table">
          <thead><tr><th>{str('hist', lang)}</th><th>{str('statementActivity', lang)}</th><th>{t('savings', lang)}</th><th>{t('principal', lang)} ({str('statementApplied', lang)}/{str('statementRecorded', lang)})</th><th>{t('interest', lang)}</th><th>{t('fine', lang)}</th><th>{str('statementLoanGiven', lang)}</th><th>{str('statementBalances', lang)}</th><th>{str('statementReceipt', lang)}</th></tr></thead>
          <tbody>{statement.rows.map(row => <tr key={row.entry.id} className={row.closed ? '' : 'statement-open'}>
            <td>{row.date}</td><td>{row.kind === 'payment' ? str('statementPayment', lang) : str('statementLoanGiven', lang)}{row.corrected && <small>{str('statementCorrection', lang)} · {row.replacedEntry ? receiptCode(row.replacedEntry) : row.corrects}</small>}{!row.closed && <small>{str('statementStatusOpen', lang)}</small>}</td>
            <td>{row.kind === 'payment' ? inr(row.savings) : '—'}</td><td>{row.kind === 'payment' ? inr(row.principalApplied) + ' / ' + inr(row.principalRecorded) : '—'}</td>
            <td>{row.kind === 'payment' ? inr(row.interest) : '—'}</td><td>{row.kind === 'payment' ? inr(row.fine) : '—'}</td><td>{row.kind === 'loan' ? <>{inr(row.loanGiven)}<small>{row.months}m · ₹{inr(row.instalment)}/m {row.rate === null ? str('statementRateUnrecorded', lang) : fmtPct(row.rate) + '%'} {row.purpose}{row.vote && <span> · {str('loanVoteSummary', lang, { ...row.vote })} · {str('statementVoteDisclaimer', lang)}</span>}</small></> : '—'}</td>
            <td>{inr(row.savingsBalance)} / {inr(row.loanBalance)}</td><td><code>{receiptCode(row.entry)}</code></td>
          </tr>)}</tbody>
        </table></div>
        <p className="muted">{str('statementHead', lang)}: <code>{statement.sourceHead ?? '—'}</code></p>
      </>}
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
