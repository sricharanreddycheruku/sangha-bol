const safe = n => Number.isSafeInteger(n) && n >= 0;
const signed = n => Number.isSafeInteger(n);

/** Build a closed-meeting cashbook only when every meeting and its source
 * start/close events are present. Cash counts are recorded claims, not bank proof. */
export function cashbookRows(group, meetings, log) {
  if (!group || !Array.isArray(group.members) || !Array.isArray(meetings) || !meetings.length || !Array.isArray(log)) return null;
  const starts = new Map(), closes = new Map(), counts = new Map();
  for (const e of log) {
    if (e.type === 'start') starts.set(e.meetingId, e);
    if (e.type === 'close') closes.set(e.meetingId, e);
    counts.set(e.meetingId, (counts.get(e.meetingId) ?? 0) + 1);
  }
  const rows = [];
  for (const meeting of meetings) {
    if (!meeting.locked) return null;
    const start = starts.get(meeting.id), close = closes.get(meeting.id);
    if (!start || !close || !start.hash || !close.hash) return null;
    const attendance = Object.values(meeting.attendance ?? {});
    const present = attendance.filter(s => s === 'present').length;
    const absent = attendance.filter(s => s === 'absent').length;
    const unmarked = group.members.length - present - absent;
    const t = meeting.totals;
    if (!safe(present) || present !== t.present || !safe(absent) || !safe(unmarked)
        || !safe(t.savings) || !safe(t.principal) || !safe(t.interest)
        || !safe(t.fines) || !safe(t.loansGiven) || !signed(t.cash)) return null;
    let status = 'not_counted', actual = '', difference = '', note = '';
    const reconciliation = meeting.reconciliation;
    if (reconciliation) {
      if (reconciliation.status === 'not_counted') {
        if (Object.keys(reconciliation).length !== 1) return null;
      } else {
        if (!['matched', 'difference'].includes(reconciliation.status)
            || !signed(reconciliation.actual) || !signed(reconciliation.difference)
            || typeof reconciliation.note !== 'string') return null;
        const delta = reconciliation.actual - t.cash;
        if (!signed(delta) || reconciliation.difference !== delta
            || (reconciliation.status === 'matched' ? delta !== 0 : delta === 0)) return null;
        status = reconciliation.status; actual = reconciliation.actual;
        difference = reconciliation.difference; note = reconciliation.note;
      }
    }
    rows.push({
      id: meeting.id, date: meeting.date, present, absent, unmarked,
      savings: t.savings, principal: t.principal, interest: t.interest,
      fines: t.fines, loansGiven: t.loansGiven, expectedNetCash: t.cash,
      countStatus: status, countedNetCash: actual, difference, note,
      entryCount: counts.get(meeting.id) ?? 0, startHash: start.hash, closeHash: close.hash
    });
  }
  return {
    rows, sample: !!group.sample, groupName: group.name,
    sourceHead: log.at(-1)?.hash ?? null, entryCount: log.length
  };
}
