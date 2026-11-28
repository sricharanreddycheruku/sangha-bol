import type { Entry, Group, MeetingView } from '../ledger';
import { verifyChain, verifyBooks } from '../chain';

// Receipt code: 6 characters taken from the SHA-256 hash of a member's turn
// entry, shown as "7K2-9QF". No letters that look like digits (I, L, O, U).
const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function receiptCode(e: Pick<Entry, 'hash' | 'receiptOrigin'>): string {
  let n = parseInt((e.receiptOrigin?.hash ?? e.hash).slice(0, 8), 16) % 2 ** 30;
  let s = '';
  for (let i = 0; i < 6; i++) { s = ALPHA[n % 32] + s; n = Math.floor(n / 32); }
  return s.slice(0, 3) + '-' + s.slice(3);
}

/** Upper case, no spaces or dashes, and the look-alike letters mapped to digits. */
export function cleanCode(text: string): string {
  return text.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
}

/** One code per member who paid in this meeting (the turn that counts, not a replaced one). */
export function receiptsFor(M: Pick<MeetingView, 'turns'>): Record<string, string> {
  return Object.fromEntries(Object.entries(M.turns).map(([id, e]) => [id, receiptCode(e)]));
}

export type ReceiptResult =
  | { status: 'unknown' }
  | { status: 'ambiguous' }
  | { status: 'ok'; entry: Entry; date: string; chainIntact: boolean }
  | { status: 'replaced'; entry: Entry; date: string; by: Entry; chainIntact: boolean }
  | { status: 'changed'; entry: Entry; date: string };

/**
 * Find the turn entry a code was printed for and say what became of it.
 * A code that is not in the log, an entry that was corrected later, and an
 * entry that no longer matches its hash each give a different answer.
 */
export async function checkReceipt(log: Entry[], code: string, group?: Group): Promise<ReceiptResult> {
  const want = cleanCode(code);
  if (want.length !== 6) return { status: 'unknown' };
  const matches = log.filter((e) => (e.type === 'turn' || e.type === 'loan') && cleanCode(receiptCode(e)) === want);
  if (matches.length === 0) return { status: 'unknown' };
  if (matches.length !== 1) return { status: 'ambiguous' };
  const entry = matches[0];
  const date = String(log.find((e) => e.type === 'start' && e.meetingId === entry.meetingId)?.values.date ?? '');
  const v = await verifyChain(log);
  if (!v.ok && v.brokenAt <= log.indexOf(entry)) return { status: 'changed', entry, date };
  const chainIntact = v.ok && (!group || (await verifyBooks(group, log)).ok);
  // A correction cannot prove anything if its part of the chain is damaged.
  let latest = entry;
  for (const candidate of log.slice(log.indexOf(entry) + 1)) {
    if (candidate.corrects !== latest.id) continue;
    if (!v.ok && v.brokenAt <= log.indexOf(candidate)) return { status: 'changed', entry, date };
    if (candidate.type !== 'turn' || candidate.member !== entry.member || candidate.meetingId !== entry.meetingId) return { status: 'changed', entry, date };
    latest = candidate;
  }
  if (latest !== entry) return { status: 'replaced', entry, date, by: latest, chainIntact };
  return { status: 'ok', entry, date, chainIntact };
}
