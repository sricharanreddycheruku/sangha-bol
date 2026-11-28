import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { seal, GENESIS } from '../src/chain';
import { sampleGroup } from '../src/sample';
import { adoptBooks, detachSync, removeRecovery, attachSync, installBooks, prepareSyncRotation, finishSyncRotation, updateGroupLanguage, saveSession, beginDemo, endDemo, appendLog, appendEntryWithSession, appendEntries, loadAll, putKV, replaceAll, SYNC_RECOVERY, type SyncRecovery } from '../src/store';
import { getKV } from '../src/app/prefs';

describe('sync recovery', () => {
  it('retains a pending token across retries and rejects stale rotation or adoption', async () => {
    const group = sampleGroup();
    const config = { groupId: 'group123', token: 'old_token_123456789' };
    const next = 'new_secret_123456789012345678901234';
    await replaceAll(group, [], true);
    await putKV('sync', config);
    const pending = await prepareSyncRotation(config, next);
    expect(pending).toEqual({ ...config, pendingToken: next });
    expect(await prepareSyncRotation(config, 'competing_secret')).toBeNull();
    expect(await prepareSyncRotation(pending!, 'competing_secret')).toEqual(pending);
    expect(await adoptBooks(group, [], { ...config, head: GENESIS })).toBe(false);
    expect(await detachSync(config)).toBe(false);
    expect(await finishSyncRotation(pending!)).toBe(true);
    expect((await loadAll()).sync).toEqual({ ...config, token: next });
    expect(await finishSyncRotation(pending!)).toBe(false);
  });

  it('persists every entry in an attendance batch and its cursor together, or none on stale or invalid input', async () => {
    const group = sampleGroup();
    const common = { time: 't', meetingId: 'meeting', alternatives: [], chosenText: '', mode: 'keypad' as const, corrects: null };
    const start = await seal([], { ...common, id: 'start', type: 'start', member: null, values: { date: '2026-11-29' } });
    const first = await seal([start], { ...common, id: 'first', type: 'attendance', member: group.members[0].id, values: { status: 'present' } });
    const second = await seal([start, first], { ...common, id: 'second', type: 'attendance', member: group.members[1].id, values: { status: 'absent' } });
    const before = { meetingId: 'meeting', step: 'rollcall' as const, index: 0 };
    const after = { ...before, index: 2 };
    await replaceAll(group, [start], true);
    await putKV('session', before);
    await expect(appendEntries([first, { ...second, prevHash: GENESIS }], after, { group, demo: false })).rejects.toThrow('invalid batch');
    expect(await loadAll()).toMatchObject({ log: [start], session: before });
    await appendEntries([first, second], after, { group, demo: false });
    expect(await loadAll()).toMatchObject({ log: [start, first, second], session: after });
    await expect(appendEntries([first, second], before, { group, demo: false })).rejects.toThrow('Ledger changed');
    expect(await loadAll()).toMatchObject({ log: [start, first, second], session: after });
  });

  it('disconnects only the selected connection and leaves a newer connection intact', async () => {
    const a = { groupId: 'firstgroup', token: 'first-secret-token' };
    const b = { groupId: 'secondgroup', token: 'second-secret-token' };
    await putKV('sync', b);
    expect(await detachSync(a)).toBe(false);
    expect(await getKV('sync')).toEqual(b);
    expect(await detachSync(b)).toBe(true);
    expect(await getKV('sync')).toBeUndefined();
  });
  it('deletes only the explicitly selected recovery copy, not a concurrent new one', async () => {
    const a = { group: { ...sampleGroup(), name: 'First' }, log: [], savedAt: '2026-11-29T01:00:00Z' };
    const b = { group: { ...sampleGroup(), name: 'Second' }, log: [], savedAt: '2026-11-29T01:00:00Z' };
    await putKV(SYNC_RECOVERY, [a, b]);
    expect(await removeRecovery(a)).toBe(true);
    expect(await getKV(SYNC_RECOVERY)).toEqual([b]);
    expect(await removeRecovery(a)).toBe(false);
    expect(await removeRecovery(b)).toBe(true);
    expect(await getKV(SYNC_RECOVERY)).toBeUndefined();
  });

  it('rejects stale writes against a different empty group or a demo swap', async () => {
    const a = { ...sampleGroup(), name: 'First' }, b = { ...sampleGroup(), name: 'Second' };
    const e = await seal([], { id: 'start', meetingId: 'meeting', time: 't', type: 'start', member: null, values: { date: '2026-11-28' }, alternatives: [], chosenText: '', mode: 'keypad', corrects: null });
    await replaceAll(a, [], true);
    const expected = { group: a, demo: false };
    await replaceAll(b, [], true);
    await expect(appendLog(e, expected)).rejects.toThrow('Group changed');
    await expect(appendEntryWithSession(e, null, expected)).rejects.toThrow('Group changed');
    expect(await updateGroupLanguage(expected, 'hi')).toBe(false);
    expect(await saveSession({ meetingId: 'meeting', step: 'rollcall', index: 0 }, expected, GENESIS)).toBe(false);
    expect(await loadAll()).toMatchObject({ group: b, log: [] });
    await beginDemo(b);
    await expect(appendLog(e, { group: b, demo: false })).rejects.toThrow('Group changed');
    await endDemo(a);
  });
  it('cannot attach a connection to replaced books and joins atomically with a recovery copy', async () => {
    const original = { ...sampleGroup(), name: 'Original' };
    const remote = { ...sampleGroup(), name: 'Remote' };
    const cfg = { groupId: 'newgroup', token: 'a_long_secret_token' };
    await replaceAll(original, [], true);
    await putKV(SYNC_RECOVERY, []);
    const stale = await loadAll();
    await replaceAll(remote, [], true);
    expect(await attachSync(stale, cfg)).toBe(false);
    expect(await installBooks(original, [], null, stale, cfg)).toBe(false);
    expect(await getKV('sync')).toBeUndefined();
    const current = await loadAll();
    expect(await installBooks(original, [], null, current, cfg)).toBe(true);
    expect(await loadAll()).toMatchObject({ group: original, sync: cfg, log: [] });
    expect(await getKV<SyncRecovery[]>(SYNC_RECOVERY)).toMatchObject([{ group: remote, log: [] }]);
  });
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
    expect(await adoptBooks(group, [remote], { ...cfg, head: local.hash, recover: true, local: { group, log: [{ ...local, values: { date: 'different' } }] } })).toBe(false);
    expect(await adoptBooks(group, [remote], { ...cfg, head: local.hash, recover: true, local: { group, log: [local] }, session: { meetingId: 'meeting', step: 'rollcall', index: 0 } })).toBe(true);
    expect((await loadAll()).session).toMatchObject({ meetingId: 'meeting', step: 'rollcall', index: 0 });
    expect((await loadAll()).log).toEqual([remote]);
    const copies = await getKV<SyncRecovery[]>(SYNC_RECOVERY);
    expect(copies).toHaveLength(1);
    expect(copies?.[0].log).toEqual([local]);
    expect(copies?.[0].group).toEqual(group);
  });
});
