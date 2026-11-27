import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { booksState, groupDigest, seal, verifyBooks } from '../src/chain';
import { sampleGroup } from '../src/sample';
import { appendEntryWithSession, loadAll, replaceAll } from '../src/store';
import { goodGroup } from '../src/validate';
import { BackupError, MAX_BACKUP_BYTES, parseBackup } from '../src/reports/restore';
import type { Entry } from '../src/ledger';

const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };
const mk = async (log: Entry[], type: Entry['type'], values: Record<string, unknown>, member: string | null = null) =>
  seal(log, { ...base, id: 'e' + log.length, meetingId: 'M', time: 't', type, member, values });

describe('store: entry and session together', () => {
  it('saves both, and a second write with the same entry number fails and changes nothing', async () => {
    const g = sampleGroup();
    await replaceAll(g, []);
    const start = await mk([], 'start', { date: '2026-11-14' });
    await appendEntryWithSession(start, { meetingId: 'M', step: 'rollcall', index: 0 });
    let d = await loadAll();
    expect(d.log).toHaveLength(1);
    expect(d.session).toEqual({ meetingId: 'M', step: 'rollcall', index: 0 });
    // a second tab that never saw the first entry builds the same entry number
    const clash = await mk([], 'start', { date: '2026-11-15' });
    await expect(appendEntryWithSession(clash, { meetingId: 'M2', step: 'rollcall', index: 0 })).rejects.toBeTruthy();
    d = await loadAll();
    expect(d.log).toHaveLength(1);
    expect(d.session?.meetingId).toBe('M');
  });
});

describe('books state', () => {
  it('tells intact, intact with opening balances not covered, and broken', async () => {
    const g = sampleGroup();
    const old = [await mk([], 'start', { date: '2026-11-14' })];
    expect(booksState(await verifyBooks(g, old))).toBe('intact_opening_not_covered');
    const log = [await mk([], 'start', { date: '2026-11-14', groupHash: await groupDigest(g) })];
    expect(booksState(await verifyBooks(g, log))).toBe('intact');
    expect(booksState(await verifyBooks(g, [{ ...log[0], values: { date: 'x', groupHash: log[0].values.groupHash } }]))).toBe('broken');
  });
});

describe('shared group check', () => {
  it('rejects negative opening money and accepts the sample', () => {
    const g = sampleGroup();
    expect(goodGroup(g)).toBe(true);
    expect(goodGroup({ ...g, members: [{ ...g.members[0], openingSavings: -1 }] })).toBe(false);
    expect(goodGroup({ ...g, members: [{ ...g.members[0], openingLoan: -5 }] })).toBe(false);
  });
});

describe('restore limits', () => {
  it('refuses a huge file and an unknown entry type before anything else', async () => {
    await expect(parseBackup(' '.repeat(MAX_BACKUP_BYTES + 1))).rejects.toBeInstanceOf(BackupError);
    const g = sampleGroup();
    const e = { ...(await mk([], 'start', { date: 'd' })), type: 'delete' };
    await expect(parseBackup(JSON.stringify({ group: g, log: [e] }))).rejects.toMatchObject({ kind: 'file' });
  });
});
