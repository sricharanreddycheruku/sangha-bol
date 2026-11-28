// Prefix matching is meaningful only for a previously verified hash chain.
const ZERO = '0'.repeat(64);
export const isHash = (value) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
export function prefixHead(log, count) {
  if (!Number.isSafeInteger(count) || count < 0 || count > log.length) return null;
  return count === 0 ? ZERO : log[count - 1].hash;
}
export function makeDelta(log, baseCount, baseHead) {
  if (!isHash(baseHead) || prefixHead(log, baseCount) !== baseHead || baseCount === log.length) return null;
  return { baseCount, baseHead, entries: log.slice(baseCount) };
}
export function appendCandidate(log, delta) {
  if (!delta || delta.baseCount !== log.length || !isHash(delta.baseHead) ||
      prefixHead(log, log.length) !== delta.baseHead || !Array.isArray(delta.entries) || !delta.entries.length) return null;
  let prev = delta.baseHead;
  for (let i = 0; i < delta.entries.length; i++) {
    const e = delta.entries[i];
    if (!e || e.seq !== log.length + i || e.prevHash !== prev || !isHash(e.hash)) return null;
    prev = e.hash;
  }
  return log.concat(delta.entries);
}
