import { appliedOf, isFlat, loanOk, loanRate, replay, round10, type Entry, type Group, type TurnValues } from '../ledger';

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

/**
 * Rows plus principal due and collected over closed meetings (for the repayment rate), and for each member
 * how many instalments in a row, up to the last closed meeting, were missed or short.
 */
export function loanWalk(g: Group, log: Entry[]): { rows: LoanRow[]; due: number; got: number; lateRun: Record<string, number>; dues: Record<string, number>; lates: Record<string, number> } {
  let dueAll = 0, gotAll = 0;
  const lateRun: Record<string, number> = {}, dues: Record<string, number> = {}, lates: Record<string, number> = {};
  const { meetings } = replay(g, log);
  const rows = new Map<string, LoanRow & { since: number }>();
  // amt: the full amount of the current loan, which a flat group charges interest on
  const cur: Record<string, { bal: number; inst: number; rate: number; amt: number }> = {};
  for (const m of g.members) {
    cur[m.id] = { bal: m.openingLoan, inst: m.instalment, rate: g.rate, amt: m.openingLoan };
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
      // she left in this meeting and was settled by payout: her loan was cleared from her savings, not missed
      const left = M.exits !== undefined && m.id in M.exits;
      if (due > 0 && M.locked && !(left && !v)) {
        dueAll += due; gotAll += Math.min(v?.principal ?? 0, due);
        if (!(v && v.principal > 0)) r.missed++;
        const short = ((t?.values as { flags?: string[] } | undefined)?.flags ?? []).includes('instalment_short');
        const late = !(v && v.principal > 0) || short;
        lateRun[m.id] = late ? (lateRun[m.id] ?? 0) + 1 : 0;
        dues[m.id] = (dues[m.id] ?? 0) + 1;
        if (late) lates[m.id] = (lates[m.id] ?? 0) + 1;
      }
      if (v) {
        // cash paid beyond the balance is not counted as repayment
        const applied = Math.min(appliedOf(v), Math.max(0, c.bal));
        c.bal -= applied; r.paid += applied; r.interestPaid += v.interest;
        if (v.principal > 0) r.since++;
      }
      if (left) c.bal = 0;
    }
    for (const e of M.loans) {
      if (e.values.decision !== 'given' || !e.member) continue;
      const c = cur[e.member], r = rows.get(e.member)!;
      const amount = Number(e.values.amount), months = Number(e.values.months);
      if (!loanOk(amount, months)) continue;
      c.bal += amount; c.inst = round10(amount / months); c.rate = loanRate(e.values) ?? g.rate; c.amt = Math.max(0, c.bal);
      r.principal += amount; r.months = months; r.since = 0;
    }
  }
  const out: LoanRow[] = [];
  for (const m of g.members) {
    const c = cur[m.id], r = rows.get(m.id)!;
    if (r.principal === 0) continue;
    r.balance = c.bal; r.instalment = c.inst;
    r.interestDue = Math.round((isFlat(g) && c.bal > 0 ? Math.max(c.bal, c.amt) : c.bal) * c.rate);
    if (c.bal <= 0) r.status = r.months > 0 && r.since < r.months ? 'closedEarly' : 'closed';
    const { since: _s, ...row } = r;
    out.push(row);
  }
  return { rows: out, due: dueAll, got: gotAll, lateRun, dues, lates };
}

export const loanBook = (g: Group, log: Entry[]): LoanRow[] => loanWalk(g, log).rows;
