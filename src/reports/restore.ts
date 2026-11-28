import { checkMeetingEvents } from '../../meeting-rules.mjs';
import { verifyBooks } from '../chain';
import type { Entry, Group } from '../ledger';
import { goodEntry, goodGroup, goodValues, isObj } from '../validate';
import { replaceAll } from '../store';

/** "file": not a backup this app wrote. "tamper": the hash chain does not hold; brokenAt is the entry number. "group": the group setup was changed after meetings were recorded. */
export class BackupError extends Error {
  constructor(public kind: 'file' | 'tamper' | 'group', public brokenAt = -1) { super(kind); }
}

/** A backup file larger than this is refused unread (about 20 years of a 30-member group is under 2 MB). */
export const MAX_BACKUP_BYTES = 8 * 1024 * 1024;

/** Reads the JSON the Records screen exports ({ group, log, chainOk }) and checks it. Throws BackupError. */
export async function parseBackup(text: string): Promise<{ group: Group; log: Entry[] }> {
  if (text.length > MAX_BACKUP_BYTES) throw new BackupError('file');
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new BackupError('file'); }
  if (!isObj(data) || !goodGroup(data.group) || !Array.isArray(data.log) || !data.log.every(goodEntry)) throw new BackupError('file');
  const log = (data.log as Entry[]).slice().sort((a, b) => a.seq - b.seq);
  const check = await verifyBooks(data.group, log);
  if (check.brokenAt >= 0) throw new BackupError('tamper', check.brokenAt);
  if (check.groupChanged) throw new BackupError('group');
  const ids = new Set(data.group.members.map((m) => m.id));
  if (!log.every((e) => goodValues(e, ids)) || !checkMeetingEvents(log).ok) throw new BackupError('file');
  return { group: data.group, log };
}

/** Replaces this phone's books with the backup. Call only after the user has confirmed. */
export async function restoreBackup(b: { group: Group; log: Entry[] }) {
  await replaceAll(b.group, b.log, true); // disconnect old sync in the same transaction
}
