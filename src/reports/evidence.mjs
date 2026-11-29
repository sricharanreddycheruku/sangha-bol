// Descriptive evidence, not a credit score or a bank's eligibility decision.
// The caller supplies closing balances and repayment statistics from the same
// closed-ledger prefix. Open meetings must not affect this report.
const sum = (xs, f) => xs.reduce((n, x) => n + f(x), 0);
export function evidenceSummary(group, meetings, members, repayment) {
  const closed = meetings.filter(m => m.locked);
  if (!closed.length) return null;
  const counts = { present: 0, absent: 0, unmarked: 0, paidPresent: 0 };
  const cash = { planned: 0, counted: 0, matched: 0, difference: 0, notCounted: 0, absoluteDifference: 0n };
  const flow = { savings: 0, principal: 0, interest: 0, fines: 0, loansGiven: 0 };
  const loansDisbursedCount = closed.reduce((n, meeting) => n + (meeting.loans ?? []).filter(e => e.values?.decision === 'given').length, 0);
  const missedRows = repayment.rows ?? [];
  const missedInstallments = sum(missedRows, row => row.missed);
  const membersWithMissed = missedRows.filter(row => row.missed > 0).length;
  const membersAtRisk = missedRows.filter(row => row.missed >= 2).length;
  const dates = closed.map(m => Date.parse(m.date)).filter(Number.isFinite).sort((a,b) => a-b);
  const gaps = dates.slice(1).map((date, i) => Math.round((date - dates[i]) / 86400000));
  const meetingGapDays = gaps.length ? { min: Math.min(...gaps), max: Math.max(...gaps) } : null;
  for (const meeting of closed) {
    for (const member of group.members) {
      const status = meeting.attendance[member.id];
      if (status === 'present') {
        counts.present++;
        if (meeting.turns[member.id]) counts.paidPresent++;
      } else if (status === 'absent') counts.absent++;
      else counts.unmarked++;
    }
    for (const field of Object.keys(flow)) flow[field] += meeting.totals[field];
    cash.planned += meeting.totals.cash;
    const r = meeting.reconciliation;
    if (!r || r.status === 'not_counted') cash.notCounted++;
    else if (r.status === 'matched' || r.status === 'difference') {
      cash.counted++;
      cash[r.status]++;
      cash.absoluteDifference += BigInt(Math.abs(r.difference));
    } else cash.notCounted++;
  }
  return {
    firstDate: closed[0].date, lastDate: closed.at(-1).date,
    closedMeetings: closed.length, memberCount: group.members.length,
    counts, cash: { ...cash, absoluteDifference: cash.absoluteDifference.toString() }, flow,
    loansDisbursedCount, missedInstallments, membersWithMissed, membersAtRisk, meetingGapDays,
    savingsBalance: sum(group.members, m => members[m.id].savingsTotal),
    loanBalance: sum(group.members, m => members[m.id].loanOutstanding),
    principalDue: repayment.due, principalCollectedAgainstDue: repayment.got,
  };
}
export function percentage(numerator, denominator) {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || numerator < 0 || denominator <= 0 || numerator > denominator) return null;
  return Number((BigInt(numerator) * 1000n + BigInt(denominator) / 2n) / BigInt(denominator)) / 10;
}
