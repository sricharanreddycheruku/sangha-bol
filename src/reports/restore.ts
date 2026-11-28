import { MAX_PLAIN_BACKUP } from './backup-crypto.mjs';
import { checkMeetingEvents, checkFinancialEvents } from '../../meeting-rules.mjs';
import { verifyBooks } from '../chain';
import { replay, type Entry, type Group } from '../ledger';
import { goodEntry, goodGroup, goodValues, isObj } from '../validate';
import { installBooks, loadAll, type Session } from '../store';

/** "file": not a backup this app wrote. "tamper": the hash chain does not hold; brokenAt is the entry number. "group": the group setup was changed after meetings were recorded. */
export class BackupError extends Error {
  constructor(public kind: 'file' | 'tamper' | 'group', public brokenAt = -1) { super(kind); }
}

/** A backup file larger than this is refused unread (about 20 years of a 30-member group is under 2 MB). */
export const MAX_BACKUP_BYTES = MAX_PLAIN_BACKUP;

/** Reads the JSON the Records screen exports ({ group, log, chainOk }) and checks it. Throws BackupError. */
export async function parseBackup(text: string): Promise<{ group: Group; log: Entry[] }> {
  if (text.length > MAX_BACKUP_BYTES || new TextEncoder().encode(text).length > MAX_BACKUP_BYTES) throw new BackupError('file');
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new BackupError('file'); }
  if (!isObj(data) || !goodGroup(data.group) || !Array.isArray(data.log) || !data.log.every(goodEntry)) throw new BackupError('file');
  const log = (data.log as Entry[]).slice().sort((a, b) => a.seq - b.seq);
  const check = await verifyBooks(data.group, log);
  if (check.brokenAt >= 0) throw new BackupError('tamper', check.brokenAt);
  if (check.groupChanged) throw new BackupError('group');
  const ids = new Set(data.group.members.map((m) => m.id));
  if (!log.every((e) => goodValues(e, ids)) || !checkMeetingEvents(log).ok || !checkFinancialEvents(data.group, log).ok || !check.ok) throw new BackupError('file');
  return { group: data.group, log };
}

/** Derive a useful resume position from actual entries, not a possibly stale UI cursor. */
export function resumeSession(group: Group, log: Entry[]): Session | null {
  const open = replay(group, log).meetings.find((m) => !m.locked);
  if (!open) return null;
  const unmarked = group.members.findIndex((m) => !open.attendance[m.id]);
  if (unmarked >= 0) return { meetingId: open.id, step: 'rollcall', index: unmarked };
  const present = group.members.filter((m) => open.attendance[m.id] === 'present');
  const next = present.findIndex((m) => !open.turns[m.id]);
  return next >= 0 ? { meetingId: open.id, step: 'turns', index: next } : { meetingId: open.id, step: 'loans', index: 0 };
}

/** Replaces this phone's books only after the user has confirmed. Preserve a recovery copy. */
export async function restoreBackup(b: { group: Group; log: Entry[] }, expected?: Awaited<ReturnType<typeof loadAll>>) {
  const before = expected ?? await loadAll();
  if (!(await installBooks(b.group, b.log, resumeSession(b.group, b.log), before))) throw new Error('Books changed before restore');
}
