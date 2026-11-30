// P1-10: ask once more when the phone is unsure, a two-thirds vote on loans, and a disputed entry
// that keeps both values as a new line in the chain.
import { seal } from '../chain';
import type { Entry } from '../ledger';

/** Speech confidence below this is asked again once. */
export const CONFIDENCE_MIN = 0.85;

/** True for the first time only: unsure speech or an ambiguous reading gets one more try, then the normal confirm takes over. */
export function needsReask(o: { confidence?: number | null; ambiguous?: boolean; asked: number }): boolean {
  if (o.asked >= 1) return false;
  const low = typeof o.confidence === 'number' && Number.isFinite(o.confidence) && o.confidence < CONFIDENCE_MIN;
  return low || !!o.ambiguous;
}

/** Yes votes a loan needs: two thirds of those present (14 present: 10). */
export const votesNeeded = (present: number) => Math.ceil((Math.max(0, present) * 2) / 3);
export const loanVoteCarried = (yes: number, present: number) => present > 0 && yes >= votesNeeded(present);

/**
 * A new line that replaces `old` and keeps what it said under values.disputed.was, so both values stay in the log.
 * Caller appends the returned entry; the old entry is never touched.
 */
export function disputedEntry(log: Entry[], old: Entry, values: Record<string, unknown>, id: string, time: string): Promise<Entry> {
  return seal(log, {
    id, time, type: old.type, meetingId: old.meetingId, member: old.member,
    values: { ...values, disputed: { was: old.values, wasId: old.id } },
    alternatives: [], chosenText: '', mode: old.mode, corrects: old.id,
  });
}
