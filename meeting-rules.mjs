// The app records whole rupees, not paise. The per-field ceiling keeps even
// a large imported ledger within exact integer arithmetic.
export const MAX_MONEY = 1_000_000_000;
export const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v) => typeof v === 'string';
export const money = (v) => Number.isSafeInteger(v) && v >= 0 && v <= MAX_MONEY;
const rate = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1;
export const loanTerms = (amount, months) => money(amount) && amount > 0 && Number.isSafeInteger(months) && months >= 1;
// Some historical UI dictionaries are ordinary objects; these keys cannot
// safely be used as member identifiers. Normal application-generated IDs are unaffected.
const memberId = (id) => str(id) && id.trim().length > 0 && !Object.prototype.hasOwnProperty.call(Object.prototype, id);

export function validGroup(g) {
  if (!isObj(g) || !str(g.name) || !g.name.trim() || !['te', 'hi', 'en'].includes(g.lang)
      || !money(g.savingsAmount) || !rate(g.rate) || !money(g.absenceFine)
      || !Array.isArray(g.members) || !g.members.length
      || (g.sample !== undefined && typeof g.sample !== 'boolean')) return false;
  const ids = new Set();
  return g.members.every((m) => {
    if (!isObj(m) || !memberId(m.id) || !str(m.name) || !m.name.trim() || !str(m.code) || ids.has(m.id)) return false;
    ids.add(m.id);
    return money(m.openingSavings) && money(m.openingLoan) && money(m.instalment);
  });
}

/** A receipt origin is only allowed on a receipt-bearing event. Its hash is
 * separately recomputed by the browser and server. */
export function validReceiptOrigin(e) {
  const o = e.receiptOrigin;
  if (o === undefined) return true;
  return ['turn', 'loan'].includes(e.type) && isObj(o) && Object.keys(o).length === 3
    && Number.isSafeInteger(o.seq) && o.seq >= 0
    && str(o.prevHash) && /^[a-f0-9]{64}$/.test(o.prevHash)
    && str(o.hash) && /^[a-f0-9]{64}$/.test(o.hash);
}

export function validEntryValues(e, ids) {
  if (!validReceiptOrigin(e) || (e.member !== null && !ids.has(e.member))) return false;
  const v = e.values;
  if (!isObj(v)) return false;
  if (e.type === 'turn') return ['savings', 'principal', 'interest', 'fine'].every((k) => money(v[k]))
    && (v.applied === undefined || (money(v.applied) && v.applied <= v.principal))
    && (v.flags === undefined || (Array.isArray(v.flags) && v.flags.every(str)))
    && (v.expected === undefined || (isObj(v.expected) && ['savings', 'instalment', 'interest', 'fine'].every((k) => money(v.expected[k]))));
  if (e.type === 'loan') return loanTerms(v.amount, v.months)
    && (v.rate === undefined || rate(v.rate)) && (v.purpose === undefined || str(v.purpose))
    && (v.instalment === undefined || money(v.instalment))
    && ['given', 'refused', 'next_month'].includes(v.decision);
  if (e.type === 'attendance') return ['present', 'absent', 'unmarked'].includes(v.status);
  if (e.type === 'start') return str(v.date) && v.date.length > 0
    && (v.groupHash === undefined || (str(v.groupHash) && /^[a-f0-9]{64}$/.test(v.groupHash)));
  return e.type === 'close';
}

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
