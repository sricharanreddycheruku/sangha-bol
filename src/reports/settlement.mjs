// Read-only illustration of one possible, explicitly selected sharing method.
// No assumption is made that recorded savings or ledger cash equals bank cash.
const integer = n => Number.isSafeInteger(n) && n >= 0;

/** Exact whole-rupee proportional allocation using the largest remainder.
 * A caller must supply an independently checked distributable cash amount,
 * with all liabilities and reserves already deducted. Outstanding member
 * loans are disallowed to avoid treating a receivable as liquid cash.
 */
export function settlementPreview(rows, pool) {
  if (!integer(pool) || !Array.isArray(rows) || !rows.length) return null;
  const ids = new Set();
  let total = 0n;
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !row.id || ids.has(row.id) ||
        !integer(row.savings) || row.outstanding !== 0) return null;
    ids.add(row.id); total += BigInt(row.savings);
  }
  if (total === 0n || total > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  const cash = BigInt(pool);
  const allocations = rows.map(row => {
    const product = cash * BigInt(row.savings);
    return { id: row.id, savings: row.savings, amount: product / total, remainder: product % total };
  });
  let left = cash - allocations.reduce((n, row) => n + row.amount, 0n);
  const ranked = allocations.slice().sort((a, b) => a.remainder === b.remainder
    ? a.id < b.id ? -1 : a.id > b.id ? 1 : 0
    : a.remainder > b.remainder ? -1 : 1);
  for (const row of ranked) {
    if (left === 0n) break;
    row.amount++; left--;
  }
  return {
    pool, totalSavings: Number(total), difference: pool - Number(total),
    rows: allocations.map(row => ({ id: row.id, savings: row.savings,
      payout: Number(row.amount), difference: Number(row.amount) - row.savings }))
  };
}

export function parsePool(text) {
  if (typeof text !== 'string' || !/^\d{1,16}$/.test(text)) return null;
  const n = Number(text);
  return integer(n) ? n : null;
}
