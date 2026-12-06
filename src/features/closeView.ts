import { replay, type Entry, type Group } from '../ledger';

/** The log as it will stand once the meeting is locked, so close-time figures match the ones after the lock. Read only: never saved. */
export function asClosed(g: Group, log: Entry[], meetingId: string): Entry[] {
  const M = replay(g, log).meetings.find((m) => m.id === meetingId);
  if (!M || M.locked) return log;
  const last = log[log.length - 1];
  return [...log, { id: 'preview-close', seq: log.length, meetingId, time: last?.time ?? '', type: 'close', member: null, values: {}, alternatives: [], chosenText: '', mode: 'voice', corrects: null, prevHash: last?.hash ?? '', hash: '' }];
}
