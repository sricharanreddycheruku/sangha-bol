import type { Entry, MeetingView } from '../ledger';
import { verifyChain } from '../chain';

// Receipt code: 6 characters taken from the SHA-256 hash of a member's turn
// entry, shown as "7K2-9QF". No letters that look like digits (I, L, O, U).
const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function receiptCode(e: Pick<Entry, 'hash'>): string {
  let n = parseInt(e.hash.slice(0, 8), 16) % 2 ** 30;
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

/** One code per member given a loan in this meeting, so the borrower can check her loan the same way. */
export function loanReceiptsFor(M: Pick<MeetingView, 'loans'>): Record<string, string> {
  return Object.fromEntries(M.loans.filter((e) => e.member && e.values.decision === 'given').map((e) => [e.member!, receiptCode(e)]));
}

/**
 * The meeting seal code: the receipt code of the close entry. Its hash covers every entry before it,
 * so the code written in the paper minutes book stops matching if anything in the meeting is changed.
 */
export function sealCode(log: Entry[], meetingId: string): string {
  const e = log.find((x) => x.type === 'close' && x.meetingId === meetingId);
  return e ? receiptCode(e) : '';
}

/** A code said aloud one character at a time: "7K2-9QF" as "7 K 2, 9 Q F". */
export const spellCode = (code: string) => code.split('-').map((p) => p.split('').join(' ')).join(', ');

/** Entries that carry a code: payments, loans given and the close of a meeting (its seal). */
const hasReceipt = (e: Entry) => e.type === 'turn' || e.type === 'close' || (e.type === 'loan' && e.values.decision === 'given');

export type ReceiptResult =
  | { status: 'unknown' }
  | { status: 'ok'; entry: Entry; date: string; chainIntact: boolean }
  | { status: 'replaced'; entry: Entry; date: string; by: Entry }
  | { status: 'changed'; entry: Entry; date: string };

/**
 * Find the turn or loan entry a code was printed for and say what became of it.
 * A code that is not in the log, an entry that was corrected later, and an
 * entry that no longer matches its hash each give a different answer.
 */
export async function checkReceipt(log: Entry[], code: string): Promise<ReceiptResult> {
  const want = cleanCode(code);
  if (want.length !== 6) return { status: 'unknown' };
  const entry = log.find((e) => hasReceipt(e) && cleanCode(receiptCode(e)) === want);
  if (!entry) return { status: 'unknown' };
  const date = String(log.find((e) => e.type === 'start' && e.meetingId === entry.meetingId)?.values.date ?? '');
  const v = await verifyChain(log);
  if (!v.ok && v.brokenAt <= log.indexOf(entry)) return { status: 'changed', entry, date };
  // follow corrections to the latest one; a correction in a damaged part of the chain, or one for
  // another member or meeting, proves nothing, so the receipt is reported as changed
  let latest = entry;
  for (let i = log.indexOf(entry) + 1; i < log.length; i++) {
    const c = log[i];
    if (c.corrects !== latest.id) continue;
    if ((!v.ok && v.brokenAt <= i) || c.type !== entry.type || c.member !== entry.member || c.meetingId !== entry.meetingId) return { status: 'changed', entry, date };
    latest = c;
  }
  if (latest !== entry) return { status: 'replaced', entry, date, by: latest };
  return { status: 'ok', entry, date, chainIntact: v.ok };
}
