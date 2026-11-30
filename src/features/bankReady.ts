// E2: the five DAY-NRLM "Panchasutras" read from the group's own books (RBI master circular, id 11743).
// It describes the books; it never says a group is eligible for anything.
import { replay, type Entry, type Group, type TurnValues } from '../ledger';
import { groupHealth } from '../reports/health';
import { loanWalk } from '../reports/loans';
import { fs, say, type Texts } from './strings';

export type PanchaId = 'meetings' | 'savings' | 'lending' | 'repayment' | 'books';
export interface PanchaCheck { id: PanchaId; pass: boolean; evidence: Record<string, number | null> }
export interface PanchaReport { checks: PanchaCheck[]; passed: number; total: number }

/** Thresholds, stated so the report can show them. */
export const PANCHA = { minMeetings: 3, maxGapDays: 45, savingsPct: 90, repayPct: 90 } as const;

const DAY = 86400000;

export function bankReadiness(g: Group, log: Entry[], chainOk: boolean, today = new Date()): PanchaReport {
  const { meetings } = replay(g, log);
  const closed = meetings.filter((m) => m.locked);
  const dates = closed.map((m) => Date.parse(m.date)).filter(Number.isFinite).sort((a, b) => a - b);
  let gap = 0;
  for (let i = 1; i < dates.length; i++) gap = Math.max(gap, Math.round((dates[i] - dates[i - 1]) / DAY));
  const sinceLast = dates.length ? Math.max(0, Math.floor(today.getTime() / DAY) - Math.floor(dates[dates.length - 1] / DAY)) : null;
  const meetingsOk = closed.length >= PANCHA.minMeetings && gap <= PANCHA.maxGapDays && sinceLast !== null && sinceLast <= PANCHA.maxGapDays;

  let present = 0, full = 0;
  for (const M of closed) for (const m of g.members) {
    if (M.attendance[m.id] !== 'present') continue;
    present++;
    const t = M.turns[m.id];
    if (t && (t.values as unknown as TurnValues).savings >= g.savingsAmount) full++;
  }
  const savingsPct = present ? Math.round((full / present) * 100) : null;

  const book = loanWalk(g, log);
  const given = meetings.reduce((s, M) => s + M.loans.filter((e) => e.values.decision === 'given').length, 0);
  const active = book.rows.filter((r) => r.balance > 0).length;
  const health = groupHealth(g, log);
  const open = meetings.filter((m) => !m.locked).length;

  const checks: PanchaCheck[] = [
    { id: 'meetings', pass: meetingsOk, evidence: { closed: closed.length, longestGapDays: dates.length > 1 ? gap : null, daysSinceLast: sinceLast } },
    { id: 'savings', pass: savingsPct !== null && savingsPct >= PANCHA.savingsPct, evidence: { paidFull: full, presentTurns: present, pct: savingsPct } },
    { id: 'lending', pass: given > 0 || active > 0, evidence: { loansGiven: given, activeLoans: active, outstanding: health.loansOutstanding } },
    { id: 'repayment', pass: health.repaymentPct !== null && health.repaymentPct >= PANCHA.repayPct, evidence: { paidPct: health.repaymentPct, due: book.due, got: book.got } },
    { id: 'books', pass: chainOk && open === 0 && closed.length > 0, evidence: { chainIntact: chainOk ? 1 : 0, openMeetings: open, closed: closed.length } },
  ];
  return { checks, passed: checks.filter((c) => c.pass).length, total: checks.length };
}

export const panchaName = (id: PanchaId): Texts => fs.pName[id] as Texts;

/** One spoken paragraph: the count and the names of the checks that need work, plus the "bank decides" line. */
export function panchaSpoken(r: PanchaReport, lang: string): string {
  const failed = r.checks.filter((c) => !c.pass).map((c) => say(panchaName(c.id), lang));
  return say(fs.pSummary(r.passed, r.total, failed), lang) + ' ' + say(fs.pNote, lang);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
const evidenceText = (e: Record<string, number | null>) => Object.entries(e).map(([k, v]) => `${k}: ${v === null ? '-' : v}`).join(', ');

/** A standalone page for window.print(): one row per check with its evidence numbers. */
export function panchaHtml(g: Group, r: PanchaReport, lang: string, date: string): string {
  const rows = r.checks.map((c) => `<tr><td>${esc(say(panchaName(c.id), lang))}</td><td>${esc(say(c.pass ? fs.pPass : fs.pFail, lang))}</td><td>${esc(evidenceText(c.evidence))}</td></tr>`).join('');
  return `<!doctype html><meta charset="utf-8"><title>${esc(say(fs.pTitle, lang))}</title>`
    + '<style>body{font:16px/1.5 sans-serif;margin:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #444;padding:6px 8px;text-align:left}</style>'
    + `<h1>${esc(say(fs.pTitle, lang))}</h1><p>${esc(g.name)}, ${esc(date)}</p>`
    + `<p>${esc(panchaSpoken(r, lang))}</p><table><tr><th></th><th></th><th></th></tr>${rows}</table>`;
}
