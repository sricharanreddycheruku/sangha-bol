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

/** Match acknowledgments to the actual verified snapshot, including empty books. */
export function matchesSyncSnapshot(reply, count, head, setup, requireSetup = false) {
  if (!reply || typeof reply !== 'object' || Array.isArray(reply) ||
      !Number.isSafeInteger(count) || count < 0 || !isHash(head) || !isHash(setup)) return false;
  return reply.count === count && reply.head === head &&
    (reply.setup === setup || (!requireSetup && reply.setup === undefined)) &&
    reply.backup === undefined && reply.delta === undefined && reply.probe === undefined;
}

/** Accept an exact code or an explicit join parameter; never match a suffix of arbitrary text. */
export function parseJoinCode(input) {
  if (typeof input !== 'string' || input.length > 4096) return null;
  const code = /^([A-Za-z0-9_-]{8,64})\.([A-Za-z0-9_-]{16,128})$/;
  let value = input.trim();
  if (!code.test(value)) {
    try {
      const u = new URL(value);
      if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) return null;
      const q = u.searchParams.getAll('join');
      const hash = new URLSearchParams(u.hash.slice(1)).getAll('join');
      const values = q.concat(hash);
      if (values.length !== 1) return null;
      value = values[0];
    } catch { return null; }
  }
  const m = code.exec(value);
  return m ? { groupId:m[1], token:m[2] } : null;
}
