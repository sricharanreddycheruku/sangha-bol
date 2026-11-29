/** RFC 9110 single byte range. Multi-range requests are deliberately unsupported. */
export function byteRange(header, size) {
  if (!Number.isSafeInteger(size) || size < 0) throw new RangeError('invalid length');
  if (!header) return {kind:'full'};
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (!m[1] && !m[2])) return {kind:'ignore'};
  const a = m[1] ? Number(m[1]) : null, b = m[2] ? Number(m[2]) : null;
  if ((a !== null && !Number.isSafeInteger(a)) || (b !== null && !Number.isSafeInteger(b))) return {kind:'unsatisfiable'};
  if (size === 0 || (a === null && b === 0)) return {kind:'unsatisfiable'};
  const start = a === null ? Math.max(0,size-b) : a;
  const end = a === null || b === null ? size-1 : Math.min(size-1,b);
  return start >= size || end < start ? {kind:'unsatisfiable'} : {kind:'partial',start,end};
}
