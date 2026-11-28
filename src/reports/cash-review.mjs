// Exact arithmetic, not a prediction of what actually happened at the meeting.
const LIMIT = 8;
const MAX_ROWS = 2000;
const MAX_MONEY = 1000000000;
const money = n => Number.isSafeInteger(n) && n >= 0 && n <= MAX_MONEY;
const kinds = { due: 0, missing: 1, extraZero: 2, missingZero: 2, swapped: 3, notPaid: 4 };

/** Rank arithmetic hypotheses for counted minus expected net settlement.
 * Each input row represents one effective ledger field, not a historical entry.
 * Loans have negative cash direction. No hypotheses are ever applied here.
 */
export function cashReview(rows, difference) {
  if (!Number.isSafeInteger(difference) || difference === 0) return { matches: [], limited: false };
  const candidates = [];
  let limited = rows.length > MAX_ROWS;
  const seen = new Set();
  for (const row of rows.slice(0, MAX_ROWS)) {
    if (!money(row.recorded) || ![1, -1].includes(row.sign) || typeof row.key !== 'string' || seen.has(row.key)) continue;
    seen.add(row.key);
    const values = new Map();
    const offer = (amount, kind) => {
      if (!money(amount) || amount === row.recorded || values.has(amount)) return;
      values.set(amount, kind);
    };
    if (money(row.due)) offer(row.due, row.missing ? 'missing' : 'due');
    if (!row.missing && row.recorded > 0) {
      if (row.recorded % 10 === 0) offer(row.recorded / 10, 'extraZero');
      offer(row.recorded * 10, 'missingZero');
      const digits = String(row.recorded);
      for (let j = 0; j + 1 < digits.length; j++) {
        if (digits[j] === digits[j + 1] || (j === 0 && digits[j + 1] === '0')) continue;
        offer(Number(digits.slice(0, j) + digits[j + 1] + digits[j] + digits.slice(j + 2)), 'swapped');
      }
      offer(0, 'notPaid');
    }
    for (const [suggested, kind] of values) {
      const delta = row.sign * (suggested - row.recorded);
      candidates.push({ key: row.key, member: row.member, field: row.field, recorded: row.recorded, suggested, delta, kind });
    }
  }
  candidates.sort((a, b) => kinds[a.kind] - kinds[b.kind] || a.key.localeCompare(b.key) || a.suggested - b.suggested);
  const singles = candidates.filter(c => c.delta === difference);
  if (singles.length > LIMIT) limited = true;
  const matches = singles.slice(0, LIMIT).map(c => [c]);
  // Search for two distinct fields using complementary deltas, not all pairs.
  // Retain at most LIMIT candidates per delta and cap displayed hypotheses.
  const prior = new Map();
  for (const c of candidates) {
    const complement = prior.get(difference - c.delta) ?? [];
    for (const p of complement) {
      if (p.key === c.key) continue;
      if (matches.length === LIMIT) { limited = true; break; }
      matches.push([p, c]);
    }
    if (matches.length === LIMIT && limited) break;
    const bucket = prior.get(c.delta) ?? [];
    if (bucket.length < LIMIT) { bucket.push(c); prior.set(c.delta, bucket); }
    else limited = true;
  }
  return { matches, limited };
}
