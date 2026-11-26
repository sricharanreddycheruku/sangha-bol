import { replay, type Entry, type Group } from '../ledger';
import { loanWalk } from './loans';

export interface MeetingHealth { id: string; date: string; locked: boolean; present: number; attendancePct: number; cash: number }

export interface GroupHealth {
  /** All members' savings, opening balances included. */
  savingsPool: number;
  loansOutstanding: number;
  /** Principal collected as a share of principal due, over closed meetings. Null when nothing was due yet. */
  repaymentPct: number | null;
  meetings: MeetingHealth[];
  /** Members with two or more missed instalments. */
  atRisk: { memberId: string; name: string; missed: number }[];
  /** Net cash taken to the bank (negative: taken out; show it without a minus sign) over closed meetings. */
  cashTotal: number;
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

export function groupHealth(g: Group, log: Entry[]): GroupHealth {
  const { members, meetings } = replay(g, log);
  const { rows: book, due, got } = loanWalk(g, log);

  const ids = Object.keys(members);
  return {
    savingsPool: ids.reduce((s, id) => s + members[id].savingsTotal, 0),
    loansOutstanding: ids.reduce((s, id) => s + members[id].loanOutstanding, 0),
    repaymentPct: due > 0 ? pct(got, due) : null,
    meetings: meetings.map((M) => ({ id: M.id, date: M.date, locked: M.locked, present: M.totals.present, attendancePct: pct(M.totals.present, g.members.length), cash: M.totals.cash })),
    atRisk: book.filter((r) => r.missed >= 2).map((r) => ({ memberId: r.memberId, name: r.name, missed: r.missed })),
    cashTotal: meetings.filter((M) => M.locked).reduce((s, M) => s + M.totals.cash, 0),
  };
}
