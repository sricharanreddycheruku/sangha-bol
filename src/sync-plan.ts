import { checkMeetingEvents, checkFinancialEvents, voteAttendanceConflict } from '../meeting-rules.mjs';
import { rebaseEntry, sameTransaction, groupDigest, verifyBooks } from './chain';
import { type Entry, type Group, replay } from './ledger';

export interface Books { group: Group; log: Entry[] }

/** Recheck the actual snapshot, not merely its stored head. Reuse the result
 * only while every serialized field is unchanged. */
export function bookVerifier() {
  let previous: string | null = null;
  let verified = false;
  return async (books: Books) => {
    try {
      const snapshot = JSON.stringify(books);
      if (snapshot === previous) return verified;
      const result = await verifyBooks(books.group, books.log);
      previous = snapshot; verified = result.ok;
      return verified;
    } catch { previous = null; verified = false; return false; }
  };
}

/**
 * What to do with the server's copy. Pure, so it is tested without a server.
 * same: nothing. push: the server is behind, send ours. adopt: take theirs (lost: some of our entries were set aside).
 */
export async function plan(local: Books, server: Books): Promise<{ act: 'same' | 'push' | 'adopt'; books?: Books; lost?: boolean }> {
  const a = local.log, b = server.log;
  const group = { ...server.group, lang: local.group.lang };
  if (await groupDigest(local.group) !== await groupDigest(server.group)) {
    return { act: 'adopt', books: { group, log: b }, lost: true };
  }
  let k = 0;
  while (k < a.length && k < b.length && a[k].hash === b[k].hash) k++;
  if (k === a.length && k === b.length) return { act: 'same' };
  if (k === b.length) return { act: 'push' };
  if (k === a.length) return { act: 'adopt', books: { group, log: b } };
  // both sides added entries: put ours after theirs when they do not touch the same thing
  const theirs = b.slice(k), ours: Entry[] = [];
  const remoteIds = new Map(b.map((e) => [e.id, e]));
  // A prior push may have reached the server just before its response was lost.
  // A resealed entry retains its ID and payload but has different chain fields.
  for (const e of a.slice(k)) {
    const existing = remoteIds.get(e.id);
    if (!existing) { ours.push(e); continue; }
    if (!(await sameTransaction(e, existing))) {
      return { act: 'adopt', books: { group, log: b }, lost: true };
    }
  }
  if (!ours.length) return { act: 'adopt', books: { group, log: b } };
  const closed = new Set(b.filter((e) => e.type === 'close').map((e) => e.meetingId));
  const clash = (e: Entry) => e.type === 'start' || e.type === 'close' || closed.has(e.meetingId)
    || theirs.some((t) => t.meetingId !== e.meetingId || t.type === 'start' || voteAttendanceConflict(e, t)
      || (t.member === e.member && (t.type === e.type || t.type === 'attendance' || e.type === 'attendance' || t.type === 'loan' || e.type === 'loan'))
      || (e.corrects !== null && t.corrects === e.corrects));
  if (ours.some(clash)) return { act: 'adopt', books: { group, log: b }, lost: true };
  const log = b.slice();
  for (const e of ours) log.push(await rebaseEntry(log, e));
  if (!checkMeetingEvents(log).ok || !checkFinancialEvents(group, log).ok) return { act: 'adopt', books: { group, log: b }, lost: true };
  try { replay(group, log); } catch { return { act: 'adopt', books: { group, log: b }, lost: true }; }
  return { act: 'push', books: { group, log } };
}

