import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { seal, GENESIS } from '../src/chain';
import { sampleGroup } from '../src/sample';
import { adoptBooks, loadAll, putKV, replaceAll, SYNC_RECOVERY, type SyncRecovery } from '../src/store';
import { getKV } from '../src/app/prefs';

describe('sync recovery', () => {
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
