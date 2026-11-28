// Narrow, deterministic grammar for the closing screen. Count entry and
// final approval are separate actions; this module never authorizes a save.
const prefixes = [
  ['cash counted deposit', 'deposit'], ['cash counted withdraw', 'withdraw'],
  ['counted deposit', 'deposit'], ['counted withdraw', 'withdraw'],
  ['లెక్కించిన జమ', 'deposit'], ['లెక్కించిన తీసివేత', 'withdraw'],
  ['lekkina jama', 'deposit'], ['lekkina teesiveta', 'withdraw'],
  ['गिनी जमा', 'deposit'], ['गिनी निकासी', 'withdraw'],
  ['gini jama', 'deposit'], ['gini nikasi', 'withdraw'],
];
export function normaliseCountText(text) {
  return text.normalize('NFC').toLowerCase().replace(/[\u200c\u200d]/g, '')
    .replace(/[౦-౯]/g, d => String('౦౧౨౩౪౫౬౭౮౯'.indexOf(d)))
    .replace(/[०-९]/g, d => String('०१२३४५६७८९'.indexOf(d)))
    .replace(/\s+/g, ' ').trim().replace(/[!?।.]$/, '').trim();
}
export function countPrefix(text) {
  const s = normaliseCountText(text);
  for (const [prefix, direction] of prefixes) {
    if (s === prefix || s.startsWith(prefix + ' ')) return { direction, amountText: s.slice(prefix.length).trim() };
  }
  return null;
}
export function countDigits(text) {
  // Plain or correctly grouped Indian/international digits, optional rupee symbol.
  const s = text.replace(/^₹\s*/, '');
  if (!/^(?:\d{1,16}|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})$/.test(s)) return null;
  const n = Number(s.replace(/,/g, ''));
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}
/** All nonempty alternatives must agree on direction and amount. A mixture of
 * count, approval and unknown speech is ambiguous, never silently chosen. */
export function chooseCount(alts, parse) {
  const texts = [...new Set(alts.filter(a => a.trim()))];
  const results = texts.map(text => {
    const prefix = countPrefix(text);
    if (!prefix) return { text, prefix: false, count: null };
    const amount = parse(prefix.amountText);
    return { text, prefix: true, count: Number.isSafeInteger(amount) && amount >= 0 ? { direction: prefix.direction, amount } : null };
  });
  if (!results.some(r => r.prefix)) return { kind: 'none' };
  const first = results[0]?.count;
  if (first && results.every(r => r.count && r.count.direction === first.direction && r.count.amount === first.amount)) return { kind: 'count', count: first };
  if (results.some(r => r.count) && results.length > 1) return { kind: 'ambiguous', choices: texts.slice(0, 3) };
  return { kind: 'invalid' };
}
