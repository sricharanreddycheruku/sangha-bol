import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { seal, GENESIS } from '../src/chain';
import { sampleGroup } from '../src/sample';
import { adoptBooks, beginDemo, endDemo, appendLog, appendEntryWithSession, loadAll, putKV, replaceAll, SYNC_RECOVERY, type SyncRecovery } from '../src/store';
import { getKV } from '../src/app/prefs';

describe('sync recovery', () => {
  it('preserves the original books and meeting cursor across an interrupted sample demo', async () => {
    const group = { ...sampleGroup(), sample: false, name: 'Real group' };
    const demo = sampleGroup();
    const body = { id: 'start', meetingId: 'meeting', time: '2026-11-28', type: 'start' as const, member: null, values: { date: '2026-11-28' }, alternatives: [], chosenText: '', mode: 'keypad' as const, corrects: null };
    const entry = await seal([], body);
    const session = { meetingId: 'meeting', step: 'rollcall' as const, index: 2 };
    await replaceAll(group, [entry], true);
    await putKV('session', session);
    expect(await beginDemo(demo)).toBe(true);
    expect(await loadAll()).toMatchObject({ group: demo, log: [], demoActive: true });
    expect(await beginDemo(demo)).toBe(false);
    await appendLog(await seal([], { ...body, id: 'sample' }));
    expect(await endDemo(demo)).toBe(true);
    expect(await loadAll()).toMatchObject({ group, log: [entry], session, demoActive: false });
    expect(await endDemo(demo)).toBe(false);
  });
  it('refuses an append prepared against a replaced ledger of the same length', async () => {
    const group = sampleGroup();
    const body = { id: 'start', meetingId: 'meeting', time: '2026-11-28', type: 'start' as const, member: null, values: { date: '2026-11-28' }, alternatives: [], chosenText: '', mode: 'keypad' as const, corrects: null };
    const a = await seal([], body);
    const b = await seal([], { ...body, id: 'replacement' });
    const stale = await seal([a], { ...body, id: 'stale' });
    await replaceAll(group, [b]);
    await expect(appendLog(stale)).rejects.toThrow('Ledger changed');
    await expect(appendEntryWithSession(stale, null)).rejects.toThrow('Ledger changed');
    expect((await loadAll()).log).toEqual([b]);
    await appendLog(await seal([b], { ...body, id: 'valid' }));
    expect((await loadAll()).log).toHaveLength(2);
  });
  it('detaches an old sync connection in the transaction that restores books', async () => {
    const group = sampleGroup();
    await putKV('sync', { groupId: 'oldgroup', token: 'oldtoken' });
    await replaceAll(group, [], true);
    expect(await getKV('sync')).toBeUndefined();
  });
  it('rejects a stale adoption and retains divergent local books before replacing them', async () => {
    const group = sampleGroup();
    const body = { id: 'start', meetingId: 'meeting', time: '2026-11-28', type: 'start' as const, member: null, values: { date: '2026-11-28' }, alternatives: [], chosenText: '', mode: 'keypad' as const, corrects: null };
    const local = await seal([], body);
    const remote = await seal([], { ...body, id: 'other' });
    const cfg = { groupId: 'group123', token: 'secret1234567890' };
    await replaceAll(group, [local]);
    await putKV('sync', cfg);
    await putKV(SYNC_RECOVERY, []);
    expect(await adoptBooks(group, [remote], { ...cfg, head: GENESIS, recover: true })).toBe(false);
    expect(await adoptBooks(group, [remote], { ...cfg, token: 'wrong', head: local.hash, recover: true })).toBe(false);
    expect((await loadAll()).log).toEqual([local]);
    expect(await getKV(SYNC_RECOVERY)).toEqual([]);
    expect(await adoptBooks(group, [remote], { ...cfg, head: local.hash, recover: true })).toBe(true);
    expect((await loadAll()).log).toEqual([remote]);
    const copies = await getKV<SyncRecovery[]>(SYNC_RECOVERY);
    expect(copies).toHaveLength(1);
    expect(copies?.[0].log).toEqual([local]);
    expect(copies?.[0].group).toEqual(group);
  });
});
