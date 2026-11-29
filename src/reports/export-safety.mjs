// Exports are tied to the exact in-memory snapshot, not just the last hash.
export function sameExportSnapshot(a,b) {
  return !!a && !!b && a.group===b.group && a.log===b.log && a.meeting===b.meeting;
}
export function exactWaText(text,max=1500) {
  if (typeof text !== 'string' || !text.trim() || !Number.isSafeInteger(max) || max<0) return null;
  try { const encoded=encodeURIComponent(text); return encoded.length<=max?encoded:null; }
  catch { return null; }
}
