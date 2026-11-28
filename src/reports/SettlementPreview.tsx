import { useState } from 'react';
import type { Ctx } from '../app/ctx';
import type { MeetingView } from '../ledger';
import { inr } from '../i18n';
import { rt } from './strings';
import { parsePool, settlementPreview } from './settlement.mjs';
import { shareText } from './minutes';

export default function SettlementPreview({ ctx, meetings, checked, onPrint }: {
  ctx: Ctx; meetings: MeetingView[]; checked: boolean; onPrint(text: string): void
}) {
  const { group, members, log, lang } = ctx;
  const [draft, setDraft] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState('');
  const open = !meetings.length || meetings.some(m => !m.locked);
  const rows = group.members.map(m => ({ id: m.id, savings: members[m.id]?.savingsTotal, outstanding: members[m.id]?.loanOutstanding }));
  const hasLoans = rows.some(m => m.outstanding !== 0);
  const pool = parsePool(draft);
  const result = checked && !open && !hasLoans && confirmed && pool !== null ? settlementPreview(rows, pool) : null;
  const name = (id: string) => group.members.find(m => m.id === id)?.name ?? id;
  const money = (n: number) => (n < 0 ? '−' : '') + '₹' + inr(Math.abs(n));
  const text = result ? [
    group.name + ' — ' + rt('settlementTitle', lang),
    group.sample ? rt('evidenceSample', lang) : rt('settlementDraft', lang),
    rt('settlementDisclaimer', lang),
    rt('settlementMethod', lang),
    rt('settlementPool', lang) + ': ' + money(result.pool),
    rt('pool', lang) + ': ' + money(result.totalSavings),
    rt('settlementDifference', lang) + ': ' + money(result.difference),
    ...result.rows.map(row => name(row.id) + ': ' + rt('pool', lang) + ' ' + money(row.savings) + ' → ' + rt('settlementPayout', lang) + ' ' + money(row.payout)),
    rt('evidenceHead', lang) + ': ' + log.at(-1)?.hash
  ].join('\n') : '';
  return <details className="card settlement">
    <summary>{rt('settlementTitle', lang)}</summary>
    <p>{rt('settlementDisclaimer', lang)}</p>
    <p className="muted">{rt('settlementMethod', lang)}</p>
    {group.sample && <p className="note warn">{rt('evidenceSample', lang)}</p>}
    {!checked || open || hasLoans ? <div className="note warn" role="status">
      {rt(!checked ? 'evidenceNeedsCheck' : open ? 'settlementOpen' : 'settlementLoans', lang)}
    </div> : <>
      <label>{rt('settlementPool', lang)}
        <input className="field" inputMode="numeric" maxLength={16} value={draft} onChange={e => { setDraft(e.target.value); setConfirmed(false); setNotice(''); }} />
      </label>
      <label><input type="checkbox" checked={confirmed} onChange={e => { setConfirmed(e.target.checked); setNotice(''); }} /> {rt('settlementConfirm', lang)}</label>
      {draft !== '' && pool === null && <p className="note warn">{rt('settlementInvalid', lang)}</p>}
      {pool !== null && confirmed && !result && <p className="note warn">{rt('settlementNoSavings', lang)}</p>}
      {result && <>
        <div className="grid2">
          <div className="card"><div className="lbl">{rt('pool', lang)}</div><b>{money(result.totalSavings)}</b></div>
          <div className="card"><div className="lbl">{rt('settlementDifference', lang)}</div><b>{money(result.difference)}</b></div>
        </div>
        <div className="rp-scroll"><table className="mtable rp-loans">
          <thead><tr><th>{rt('colName', lang)}</th><th>{rt('pool', lang)}</th><th>{rt('settlementPayout', lang)}</th></tr></thead>
          <tbody>{result.rows.map(row => <tr key={row.id}><td>{name(row.id)}</td><td>{money(row.savings)}</td><td><b>{money(row.payout)}</b></td></tr>)}</tbody>
          <tfoot><tr><th>{rt('settlementTotal', lang)}</th><td>{money(result.totalSavings)}</td><td>{money(result.pool)}</td></tr></tfoot>
        </table></div>
        <p className="muted">{rt('settlementPrivate', lang)}</p>
        <div className="row wrap"><button className="secondary" onClick={() => onPrint(text)}>🖨 {rt('print', lang)}</button>
          <button className="secondary" onClick={async () => { const s = await shareText(rt('settlementTitle', lang), text); setNotice(s === 'copied' ? rt('copied', lang) : ''); }}>📤 {rt('share', lang)}</button>
        </div>
        {notice && <p role="status">{notice}</p>}
      </>}
    </>}
  </details>;
}
