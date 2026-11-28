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
