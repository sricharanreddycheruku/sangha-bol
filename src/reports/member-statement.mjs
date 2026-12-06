// A member-only statement rebuilt from effective ledger entries.
// Export is enabled only when these balances match the app's replay.
const safe = n => Number.isSafeInteger(n) && n >= 0;
const add = (a, b) => {
  const n = a + b;
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
};
const instalmentFor = (amount, months) => Math.max(10, Math.round(amount / months / 10) * 10);

export function memberStatement(group, log, memberId, finalState) {
  if (!group || !Array.isArray(group.members) || !Array.isArray(log)) return null;
  const member = group.members.find(m => m.id === memberId);
  if (!member || !safe(member.openingSavings) || !safe(member.openingLoan)
      || !finalState || !safe(finalState.savingsTotal) || !safe(finalState.loanOutstanding)) return null;

  const byId = new Map(log.map((entry, index) => [entry.id, { entry, index }]));
  const replaced = new Set(log.filter(e => e.type === 'turn' && e.corrects).map(e => e.corrects));
  const dates = new Map(), starts = new Set(), closed = new Set();
  for (const e of log) {
    if (e.type === 'start') { dates.set(e.meetingId, String(e.values?.date ?? '')); starts.add(e.meetingId); }
    if (e.type === 'close') closed.add(e.meetingId);
  }

  let savings = member.openingSavings, loan = member.openingLoan;
  const totals = { savings: 0, principalRecorded: 0, principalApplied: 0, interest: 0, fine: 0, loansDisbursed: 0 };
  const rows = [];
  let exited = false;
  for (let index = 0; index < log.length; index++) {
    const e = log[index];
    if (e.member !== memberId) continue;
    if (e.type === 'turn' && !replaced.has(e.id)) {
      const v = e.values ?? {};
      if (![v.savings, v.principal, v.interest, v.fine].every(safe)) return null;
      const requested = v.applied ?? v.principal;
      if (!safe(requested) || requested > v.principal) return null;
      const applied = Math.min(requested, loan);
      const prior = e.corrects ? byId.get(e.corrects) : null;
      const replacedEntry = prior?.entry ?? null;
      if (e.corrects && (!prior || prior.index >= index || replacedEntry.type !== 'turn' || replacedEntry.member !== memberId || replacedEntry.meetingId !== e.meetingId)) return null;
      const nextSavings = add(savings, v.savings);
      const nextTotalSavings = add(totals.savings, v.savings);
      const nextRecorded = add(totals.principalRecorded, v.principal);
      const nextApplied = add(totals.principalApplied, applied);
      const nextInterest = add(totals.interest, v.interest);
      const nextFine = add(totals.fine, v.fine);
      if ([nextSavings, nextTotalSavings, nextRecorded, nextApplied, nextInterest, nextFine].some(x => x === null)) return null;
      savings = nextSavings; loan -= applied;
      totals.savings = nextTotalSavings; totals.principalRecorded = nextRecorded;
      totals.principalApplied = nextApplied; totals.interest = nextInterest; totals.fine = nextFine;
      rows.push({ entry: e, date: dates.get(e.meetingId) ?? '', meetingId: e.meetingId,
        kind: 'payment', savings: v.savings, principalRecorded: v.principal,
        principalApplied: applied, interest: v.interest, fine: v.fine, loanGiven: 0,
        months: 0, instalment: 0, rate: null, vote: null, purpose: '', corrected: !!e.corrects,
        corrects: e.corrects ?? null, replacedEntry,
        closed: closed.has(e.meetingId), savingsBalance: savings, loanBalance: loan });
    } else if (e.type === 'loan' && e.values?.decision === 'given') {
      const amount = e.values.amount, months = e.values.months;
      if (!safe(amount) || amount < 1 || !Number.isSafeInteger(months) || months < 1) return null;
      const nextLoan = add(loan, amount), nextTotal = add(totals.loansDisbursed, amount);
      if (nextLoan === null || nextTotal === null) return null;
      loan = nextLoan; totals.loansDisbursed = nextTotal;
      const instalment = e.values.instalment === undefined ? instalmentFor(amount, months) : e.values.instalment;
      const rate = typeof e.values.rate === 'number' && Number.isFinite(e.values.rate) && e.values.rate >= 0 ? e.values.rate : null;
      let vote = null;
      if (e.values.vote !== undefined) {
        const v = e.values.vote;
        if (!v || v.rule !== 'majority_present' || ![v.present, v.support, v.oppose, v.abstain].every(safe)
            || v.present < 1 || v.support + v.oppose + v.abstain !== v.present || v.support <= Math.floor(v.present / 2)) return null;
        vote = { rule: v.rule, present: v.present, support: v.support, oppose: v.oppose, abstain: v.abstain };
      }
      if (!safe(instalment)) return null;
      rows.push({ entry: e, date: dates.get(e.meetingId) ?? '', meetingId: e.meetingId,
        kind: 'loan', savings: 0, principalRecorded: 0, principalApplied: 0,
        interest: 0, fine: 0, loanGiven: amount, months, instalment, rate, vote,
        purpose: typeof e.values.purpose === 'string' ? e.values.purpose : '',
        corrected: false, corrects: null, replacedEntry: null, closed: closed.has(e.meetingId), savingsBalance: savings, loanBalance: loan });
    } else if (e.type === 'exit' && !exited) {
      // she left the group: her savings less her loan is paid out (or paid in) and both balances end at zero
      exited = true;
      rows.push({ entry: e, date: dates.get(e.meetingId) ?? '', meetingId: e.meetingId,
        kind: 'exit', savings: 0, principalRecorded: 0, principalApplied: 0, interest: 0, fine: 0, loanGiven: 0,
        months: 0, instalment: 0, rate: null, vote: null, purpose: '', corrected: false, corrects: null, replacedEntry: null,
        closed: closed.has(e.meetingId), payout: savings - loan, savingsBalance: 0, loanBalance: 0 });
      savings = 0; loan = 0;
    }
  }
  if (savings !== finalState.savingsTotal || loan !== finalState.loanOutstanding) return null;
  const allMeetingsClosed = starts.size > 0 && [...starts].every(id => closed.has(id));
  return {
    memberId, openingSavings: member.openingSavings, openingLoan: member.openingLoan,
    closingSavings: savings, closingLoan: loan, totals, rows,
    allMeetingsClosed, closedMeetings: closed.size, meetingCount: starts.size,
    correctionCount: rows.filter(r => r.corrected).length,
    sourceHead: log.at(-1)?.hash ?? null, entryCount: log.length
  };
}
