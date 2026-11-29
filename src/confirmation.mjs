/** Keep an explicit zero distinct from an untouched keypad. */
export function appendDigit(value, digit) {
  if (!/^[0-9]$/.test(digit)) return value;
  const next = value === '0' ? digit : value + digit;
  return next.length <= 10 ? next : value;
}

/** Confirm exactly the amounts and ledger position that were read back. */
export function samePayment(a, b) {
  return !!a && a.head === b.head && a.member === b.member && a.meetingId === b.meetingId &&
    a.corrects === b.corrects && ['savings', 'principal', 'interest', 'fine'].every(k => a.values[k] === b.values[k]);
}

// Financial approval is deliberately stricter than fuzzy speech parsing.
// An unknown or conflicting recognition alternative must never authorize money.
const APPROVAL = new Set(['yes', 'yes please', 'yes sir', 'yes maam', 'ok', 'okay', 'correct', 'confirmed',
  'sare', 'sarenandi', 'sare nandi', 'avunu', 'avunandi', 'avunu andi', 'alaage', 'alage',
  'సరే', 'సరేనండి', 'సరే అండి', 'అవును', 'అవునండి', 'అవును అండి', 'అలాగే', 'ఓకే',
  'haan', 'han', 'ha', 'haan ji', 'ji haan', 'theek hai', 'thik hai', 'हाँ', 'हां', 'हाँ जी', 'हां जी', 'जी हाँ', 'जी हां', 'ठीक है', 'जी हाँ जी']);
const approvalText = (s) => s.normalize('NFC').toLowerCase().replace(/[\u200c\u200d]/g, '')
  .replace(/[.,!?;।:]+/g, ' ').replace(/\s+/g, ' ').trim();
export function isExplicitApproval(alternatives) {
  const spoken = alternatives.map(approvalText).filter(Boolean);
  return spoken.length > 0 && spoken.every(s => APPROVAL.has(s));
}

/** Distinct nonempty interpretations of a loan field require human selection. */
export function conflictingLoanReadings(readings) {
  return ['member', 'amount', 'months', 'rate', 'purpose'].some(key => {
    const values = readings.map(r => r[key]).filter(v => v !== null && v !== undefined && v !== '');
    return new Set(values).size > 1;
  });
}

/** Do not choose a loan decision by parser score when another transcript says something else. */
export function conflictingLoanActions(actions) {
  const signatures = actions.map(a => [...new Set(a)].sort().join('|'));
  return signatures.some(s => s.includes('|')) || new Set(signatures).size > 1;
}

/** Switching from an identified borrower must discard all unstated old terms.
 * A request entered before any borrower is identified may retain those terms. */
export function loanDraftForBorrower(previous, next, draft, spoken) {
  const switched = previous !== null && previous !== next;
  const fresh = spoken.amount != null && spoken.amount > 0;
  return {
    amount: fresh ? spoken.amount : switched ? null : draft.amount,
    months: fresh ? spoken.months ?? null : switched ? null : spoken.months ?? draft.months,
    purpose: fresh ? spoken.purpose ?? '' : switched ? '' : draft.purpose,
    rate: spoken.rate ?? (switched ? null : draft.rate),
  };
}
