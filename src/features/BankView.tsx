import { useState } from 'react';
import { activeMembers, inMeeting, isFlat, replay, type Entry, type Group } from '../ledger';
import { ev } from './eventStrings';
import { inr } from '../i18n';
import { Icon } from '../app/icons';
import { groupHealth } from '../reports/health';
import { loanWalk } from '../reports/loans';
import { shareText } from '../reports/minutes';
import { bankReadiness, panchaName } from './bankReady';
import { fs, say } from './strings';
import { printDoc } from './PrintSheet';
import { bankDoc } from '../reports/printDocs';
import type { Lang } from '../ledger';
import { gs } from './groupStrings';
import { fmtPct } from '../app/setup';
import './bankview.css';

/** A flat-interest group says so to the bank; reducing balance is the usual and needs no line. */
const methodLine = (g: Group, lang: string) => (isFlat(g) ? `${gs('intMethod', lang as Lang)}: ${gs('intFlat', lang as Lang)}, ${fmtPct(g.rate)}%` : '');

const b = fs.bv;

/** The numbers a bank officer or CRP reads: totals, each member's position, readiness, recent meetings. */
export function bankFacts(g: Group, log: Entry[], chainOk: boolean, date: string) {
  const { members, meetings } = replay(g, log);
  const health = groupHealth(g, log);
  const late = loanWalk(g, log).rows.filter((r) => r.status === 'active' && r.missed > 0);
  // members who left the group are settled and out: not counted, not listed
  const active = activeMembers(g, members);
  return {
    health, members: active.length,
    ready: bankReadiness(g, log, chainOk, new Date(date)),
    rows: active.map((m) => ({ id: m.id, name: m.name, savings: members[m.id]?.savingsTotal ?? 0, loan: Math.max(0, members[m.id]?.loanOutstanding ?? 0),
      missed: late.find((r) => r.memberId === m.id)?.missed ?? 0 })),
    overdue: { members: late.length, amount: late.reduce((s, r) => s + Math.min(r.missed * r.instalment, r.balance), 0) },
    last: meetings.filter((M) => M.locked || Object.keys(M.turns).length).slice(-6).reverse().map((M) => ({ id: M.id, date: M.date, locked: M.locked, present: M.totals.present,
      size: inMeeting(g, M).length, savings: M.totals.savings, collected: M.totals.principal + M.totals.interest + M.totals.fines,
      exits: Object.entries(M.exits ?? {}).map(([id, payout]) => ({ name: g.members.find((m) => m.id === id)?.name ?? '?', payout })) })),
  };
}

/** Payouts to members who left the group, one line per meeting, so the cash adds up on the sheet. */
export const exitLines = (last: ReturnType<typeof bankFacts>['last'], lang: string) =>
  last.filter((m) => m.exits.length).map((m) => `${m.date} · ${ev('exitTitle', lang as Lang)}: ${m.exits.map((x) => `${x.name} ₹${inr(x.payout)}`).join('; ')}`);

/** Plain-text summary for WhatsApp or SMS. */
export function bankSummary(g: Group, log: Entry[], chainOk: boolean, lang: string, date: string): string {
  const f = bankFacts(g, log, chainOk, date);
  return [
    `${say(b.title, lang)}: ${g.name}, ${date}`,
    `${say(b.members, lang)}: ${f.members}`,
    ...(isFlat(g) ? [methodLine(g, lang)] : []),
    `${say(b.savings, lang)}: ₹${inr(f.health.savingsPool)}`,
    `${say(b.out, lang)}: ₹${inr(f.health.loansOutstanding)}`,
    `${say(b.overdue, lang)}: ${f.overdue.members}, ₹${inr(f.overdue.amount)}`,
    `${say(fs.pTitle, lang)}: ${f.ready.passed}/${f.ready.total}`,
    ...f.ready.checks.map((c) => `- ${say(panchaName(c.id), lang)}: ${say(c.pass ? fs.pPass : fs.pFail, lang)}`),
    say(chainOk ? b.intact : b.broken, lang),
    say(fs.pNote, lang),
  ].join('\n');
}

/** Read-only view of the group's books for a bank officer or CRP, laid out to print on one or two pages. */
export function BankView({ group, log, chainOk, lang, date, onBack }: {
  group: Group; log: Entry[]; chainOk: boolean; lang: string; date: string; onBack(): void;
}) {
  const f = bankFacts(group, log, chainOk, date);
  const [note, setNote] = useState('');
  const share = async () => {
    const r = await shareText(`${group.name} ${date}`, bankSummary(group, log, chainOk, lang, date));
    setNote(r === 'copied' ? say(b.copied, lang) : '');
  };
  return (
    <section className="bv" aria-label={say(b.title, lang)}>
      <div className="innav">
        <button className="back" onClick={onBack}><Icon name="back" size={18} /> {say(b.back, lang)}</button>
      </div>
      <h1>{say(b.title, lang)}</h1>
      <p className="bv-head"><b>{group.name}</b> · <span className="nowrap">{date}</span></p>
      <p className="muted">{say(b.who, lang)}</p>
      {isFlat(group) && <p className="muted">{methodLine(group, lang)}</p>}
      <div className={'bv-chain ' + (chainOk ? 'ok' : 'bad')} role="status">
        <Icon name={chainOk ? 'check' : 'alert'} size={18} /> {say(chainOk ? b.intact : b.broken, lang)}
      </div>

      <div className="bv-kpis">
        <div className="card"><div className="lbl">{say(b.members, lang)}</div><div className="num sm">{f.members}</div></div>
        <div className="card"><div className="lbl">{say(b.savings, lang)}</div><div className="num sm">₹{inr(f.health.savingsPool)}</div></div>
        <div className="card"><div className="lbl">{say(b.out, lang)}</div><div className="num sm">₹{inr(f.health.loansOutstanding)}</div></div>
        <div className={'card' + (f.overdue.members ? ' bv-warn' : '')}>
          <div className="lbl">{say(b.overdue, lang)}</div>
          <div className="num sm">₹{inr(f.overdue.amount)}</div>
          <div className="muted">{say(b.members, lang)}: {f.overdue.members}</div>
        </div>
      </div>

      <div className="card bv-ready">
        <div className="lbl">{say(fs.pTitle, lang)} <b className="bv-score">{f.ready.passed}/{f.ready.total}</b></div>
        {f.ready.checks.map((c) => (
          <div className="rp-prow" key={c.id}>
            <span>{say(panchaName(c.id), lang)}</span>
            <b className={c.pass ? 'rp-pok' : 'rp-pwarn'}>{say(c.pass ? fs.pPass : fs.pFail, lang)}</b>
          </div>
        ))}
        <p className="muted">{say(fs.pNote, lang)}</p>
      </div>

      <h2>{say(b.members, lang)}</h2>
      <table className="mtable bv-table">
        <thead><tr><th>{say(b.name, lang)}</th><th>{say(b.savings, lang)}</th><th>{say(b.loan, lang)}</th><th>{say(b.missed, lang)}</th></tr></thead>
        <tbody>{f.rows.map((r) => (
          <tr key={r.id}><td>{r.name}</td><td>₹{inr(r.savings)}</td><td>{r.loan ? '₹' + inr(r.loan) : '-'}</td><td className={r.missed >= 2 ? 'rp-bad' : ''}>{r.missed || '-'}</td></tr>
        ))}</tbody>
      </table>

      <h2>{say(b.last, lang)}</h2>
      {f.last.length === 0 ? <p className="muted">{say(b.noMeet, lang)}</p> : (
        <table className="mtable bv-table">
          <thead><tr><th>{say(b.date, lang)}</th><th>{say(b.present, lang)}</th><th>{say(b.savings, lang)}</th><th>{say(b.collected, lang)}</th></tr></thead>
          <tbody>{f.last.map((m) => (
            <tr key={m.id}><td><span className="nowrap">{m.date}</span>{m.locked ? '' : ' …'}</td><td>{m.present}/{m.size}</td><td>₹{inr(m.savings)}</td><td>₹{inr(m.collected)}</td></tr>
          ))}</tbody>
        </table>
      )}
      {exitLines(f.last, lang).map((l) => <p className="muted" key={l}>{l}</p>)}

      <div className="row noprint">
        <button className="secondary" onClick={() => printDoc(bankDoc(group, log, chainOk, lang as Lang, date), lang as Lang)}><Icon name="print" /> {say(fs.print, lang)}</button>
        <button className="secondary" onClick={share}><Icon name="share" /> {say(b.share, lang)}</button>
      </div>
      {note && <div className="note noprint" role="status">{note}</div>}
    </section>
  );
}
