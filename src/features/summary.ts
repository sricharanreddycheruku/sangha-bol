// E5 spoken month summary at close and E8 next-meeting due per member, E18 "my balance", E19 overdue list.
// Every amount comes from the ledger; nothing here asks a model.
import { activeMembers, expectedFor, inMeeting, owedOf, replay, type Entry, type Group, type MeetingView, type MemberState } from '../ledger';
import { loanWalk } from '../reports/loans';
import { matchName } from '../parser';
import { fs, say, type Texts } from './strings';

export interface MonthSummary {
  present: number; members: number; saved: number; loans: number; loanTotal: number;
  /** match / off when the box was counted at close, uncounted otherwise */
  cash: 'match' | 'off' | 'uncounted';
}

export function monthSummary(g: Group, log: Entry[], meetingId: string): MonthSummary | null {
  const M = replay(g, log).meetings.find((m) => m.id === meetingId);
  if (!M) return null;
  const close = [...log].reverse().find((e) => e.type === 'close' && e.meetingId === meetingId);
  const counted = close && typeof close.values.counted === 'number' ? close.values.counted : null;
  const given = M.loans.filter((e) => e.values.decision === 'given');
  return {
    present: M.totals.present, members: inMeeting(g, M).length, saved: M.totals.savings,
    loans: given.length, loanTotal: M.totals.loansGiven,
    cash: counted === null ? 'uncounted' : counted === M.totals.cash ? 'match' : 'off',
  };
}

export const monthSpoken = (s: MonthSummary): Texts => fs.month(s);

export interface NextDue { memberId: string; name: string; total: number; savings: number; instalment: number; interest: number }

/** What each member pays at the next meeting, from her balances after everything saved so far. */
export function nextDue(g: Group, log: Entry[]): NextDue[] {
  const { members } = replay(g, log);
  return g.members.map((m) => {
    const x = expectedFor(g, members[m.id]);
    return { memberId: m.id, name: m.name, savings: x.savings, instalment: x.instalment, interest: x.interest, total: x.savings + x.instalment + x.interest };
  });
}

export const nextDueSpoken = (d: NextDue): Texts => fs.nextDue(d.name, d.total, d);

export interface Balance { memberId: string; name: string; savings: number; loanLeft: number; nextDue: number }

/** Savings, loan left and next due for one member. */
export function balanceOf(g: Group, log: Entry[], memberId: string): Balance | null {
  const m = g.members.find((x) => x.id === memberId);
  const st = replay(g, log).members[memberId];
  if (!m || !st) return null;
  const x = expectedFor(g, st);
  return { memberId, name: m.name, savings: st.savingsTotal, loanLeft: Math.max(0, st.loanOutstanding), nextDue: x.savings + x.instalment + x.interest };
}

export type BalanceAnswer = { kind: 'ok'; text: Texts; balance: Balance } | { kind: 'ask'; text: Texts; names: string[] } | { kind: 'none'; text: Texts };

/** "my balance" by voice: the member says her name; ambiguous names are asked about, never guessed. */
export function myBalance(g: Group, log: Entry[], heard: string): BalanceAnswer {
  const r = matchName(heard, g.members.map((m) => m.name));
  if (r.best) {
    const b = balanceOf(g, log, g.members.find((m) => m.name === r.best)!.id)!;
    return { kind: 'ok', balance: b, text: fs.myBalance(b.name, b.savings, b.loanLeft, b.nextDue) };
  }
  if (r.ambiguous) return { kind: 'ask', names: r.close, text: fs.whichOne(r.close) };
  return { kind: 'none', text: fs.noMember };
}

export interface Overdue { memberId: string; name: string; missed: number; /** instalments missed, in rupees (capped at the balance) */ late: number; balance: number }

/** Members with missed instalments, worst first, with the money behind them. */
export function overdueAtStart(g: Group, log: Entry[]): Overdue[] {
  return loanWalk(g, log).rows.filter((r) => r.missed > 0 && r.balance > 0)
    .map((r) => ({ memberId: r.memberId, name: r.name, missed: r.missed, late: Math.min(r.balance, r.missed * r.instalment), balance: r.balance }))
    .sort((a, b) => b.missed - a.missed || b.late - a.late || a.name.localeCompare(b.name));
}

export const overdueSpoken = (rows: Overdue[]): Texts => (rows.length ? fs.overdue(rows) : fs.overdueNone);
export { say };

/** The four numbers on Home: members, savings held, loans still out, and the cash of the open (else the last) meeting. */
export function homeTiles(g: Group, members: Record<string, MemberState>, meetings: MeetingView[]) {
  const st = g.members.map((m) => members[m.id]).filter(Boolean);
  const M = meetings.find((m) => !m.locked) ?? meetings[meetings.length - 1];
  return {
    members: activeMembers(g, members).length,
    pool: st.reduce((a, m) => a + m.savingsTotal, 0),
    loans: st.reduce((a, m) => a + owedOf(m), 0),
    cash: M?.totals.cash ?? 0,
  };
}
