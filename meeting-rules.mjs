// Shared between the browser, backup importer and Node sync server.
// Hashes authenticate the event order against a known head; these rules check
// whether that order represents a coherent set of meeting books.
export function checkMeetingEvents(log) {
  let open = null;
  const meetings = new Set();
  const ids = new Set();
  let turns = new Map();
  const bad = (index, reason) => ({ ok: false, index, reason });
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (!e.id || ids.has(e.id) || !e.meetingId) return bad(i, 'identity');
    ids.add(e.id);
    if (e.type === 'start') {
      if (open !== null || meetings.has(e.meetingId) || e.member !== null || e.corrects !== null) return bad(i, 'start');
      meetings.add(e.meetingId);
      open = e.meetingId;
      turns = new Map();
      continue;
    }
    if (open === null || e.meetingId !== open) return bad(i, 'meeting');
    if (e.type === 'close') {
      if (e.member !== null || e.corrects !== null) return bad(i, 'close');
      open = null;
      continue;
    }
    if (e.member === null || !e.member) return bad(i, 'member');
    if (e.type === 'turn') {
      const previous = turns.get(e.member);
      if (previous === undefined ? e.corrects !== null : e.corrects !== previous) return bad(i, 'correction');
      if (e.values.applied !== undefined && e.values.applied > e.values.principal) return bad(i, 'principal');
      turns.set(e.member, e.id);
    } else if (e.type === 'attendance' || e.type === 'loan') {
      if (e.corrects !== null) return bad(i, 'correction');
      if (e.type === 'loan' && !['given', 'refused', 'next_month'].includes(e.values.decision)) return bad(i, 'decision');
    } else return bad(i, 'type');
  }
  return { ok: true, index: -1, reason: null };
}
