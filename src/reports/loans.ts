import { appliedOf, loanOk, loanRate, replay, instalmentFor, type Entry, type Group, type TurnValues } from '../ledger';

/** One member's loan position, built by walking the meetings in order. */
export interface LoanRow {
  memberId: string; name: string;
  /** Opening balance plus every loan given since the app started. */
  principal: number;
  /** Term of the latest loan (opening loans: balance / instalment, rounded up). 0 when unknown. */
  months: number;
  instalment: number;
  /** Interest due next meeting at the rate of her loan. */
  interestDue: number;
  /** Interest collected so far. */
  interestPaid: number;
  paid: number;
  balance: number;
  /** Closed meetings where an instalment was due and no principal came in. */
  missed: number;
  status: 'active' | 'closed' | 'closedEarly';
}

/** Rows plus principal due and collected over closed meetings (for the repayment rate). */
export function loanWalk(g: Group, log: Entry[]): { rows: LoanRow[]; due: number; got: number } {
  let dueAll = 0, gotAll = 0;
  const { meetings } = replay(g, log);
  const rows = new Map<string, LoanRow & { since: number }>();
  const cur: Record<string, { bal: number; inst: number; rate: number }> = Object.create(null);
  for (const m of g.members) {
    cur[m.id] = { bal: m.openingLoan, inst: m.instalment, rate: g.rate };
    rows.set(m.id, {
      memberId: m.id, name: m.name, principal: m.openingLoan,
      months: m.instalment > 0 ? Math.ceil(m.openingLoan / m.instalment) : 0,
      instalment: m.instalment, interestDue: 0, interestPaid: 0, paid: 0, balance: m.openingLoan, missed: 0, status: 'active', since: 0,
    });
  }
  for (const M of meetings) {
    for (const m of g.members) {
      const c = cur[m.id], r = rows.get(m.id)!;
      const due = Math.min(c.inst, c.bal);
      const t = M.turns[m.id];
      const v = t ? (t.values as unknown as TurnValues) : null;
      const applied = v ? Math.min(appliedOf(v), Math.max(0, c.bal)) : 0;
      if (due > 0 && M.locked) {
        dueAll += due; gotAll += Math.min(applied, due);
        if (applied <= 0) r.missed++;
      }
      if (v) {
        // cash paid beyond the balance is not counted as repayment
        c.bal -= applied; r.paid += applied; r.interestPaid += v.interest;
        if (applied > 0) r.since++;
      }
    }
    for (const e of M.loans) {
      if (e.values.decision !== 'given' || !e.member) continue;
      const c = cur[e.member], r = rows.get(e.member)!;
      const amount = Number(e.values.amount), months = Number(e.values.months);
      if (!loanOk(amount, months)) continue;
      c.bal += amount; c.inst = instalmentFor(amount, months); c.rate = loanRate(e.values) ?? g.rate;
      r.principal += amount; r.months = months; r.since = 0;
    }
  }
  const out: LoanRow[] = [];
  for (const m of g.members) {
    const c = cur[m.id], r = rows.get(m.id)!;
    if (r.principal === 0) continue;
    r.balance = c.bal; r.instalment = c.inst;
    r.interestDue = Math.round(c.bal * c.rate);
    if (c.bal <= 0) r.status = r.months > 0 && r.since < r.months ? 'closedEarly' : 'closed';
    const { since: _s, ...row } = r;
    out.push(row);
  }
  return { rows: out, due: dueAll, got: gotAll };
}

export const loanBook = (g: Group, log: Entry[]): LoanRow[] => loanWalk(g, log).rows;
