import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { groupDigest, seal } from '../src/chain';
import type { Entry, Group } from '../src/ledger';
import { sampleGroup } from '../src/sample';
import { appendEntryWithSession, appendLog, beginSampleBooks, BooksChangedError, loadSyncSnapshot, putKV, replaceAll, restoreSampleBooks, StorageFullError } from '../src/store';

const sample = sampleGroup(), real = { ...sample, name: 'Retained group', sample: false };
const cfg = { groupId: 'sample001', token: 'sample_token_123456789', code: '123456' };
const add = (log: Entry[], group: Group, type: 'start' | 'turn' = 'turn') => seal(log, {
  id: crypto.randomUUID(), meetingId: type === 'start' ? 'meeting' : log[0].meetingId, time: '2026-11-28', type, member: type === 'turn' ? 'm1' : null,
  values: type === 'start' ? { date: '2026-11-28' } : { savings: 233, principal: 0, interest: 0, fine: 0 }, alternatives: [], chosenText: '', mode: 'keypad', corrects: null,
});
async function initial(group: Group = real, empty = false) {
  const log: Entry[] = [];
  if (!empty) {
    const start = await add(log, group, 'start');
    const { seq, prevHash, hash, ...body } = start;
    log.push(await seal([], { ...body, values: { date: '2026-11-28', groupHash: await groupDigest(group) } }));
  }
  await replaceAll(group, log, true); await putKV('sync', cfg);
  if (!empty) await putKV('session', { meetingId: 'meeting', step: 'turns', index: 0 });
  return log;
}
afterEach(() => vi.restoreAllMocks());

describe('sample and recording coordination between tabs', () => {
  it('claims the sample and keeps the original books, position and sync settings in one transaction', async () => {
    const log = await initial(), before = await loadSyncSnapshot();
    expect(await beginSampleBooks(sample, 'owner-one')).toBe(true);
    const active = await loadSyncSnapshot();
    expect(active.group).toEqual(sample); expect(active.log).toEqual([]); expect(active.session).toBeUndefined(); expect(active.sync).toEqual(cfg);
    expect(active.demo).toEqual({ owner: 'owner-one', group: real, log, session: before.session });
    expect(await restoreSampleBooks(sample, 'owner-one')).toBe(true); expect(await loadSyncSnapshot()).toEqual(before);
  });

  it('allows only one of two concurrent starts to own the saved original books', async () => {
    const log = await initial();
    const claims = await Promise.all([beginSampleBooks(sample, 'owner-one'), beginSampleBooks(sample, 'owner-two')]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect((await loadSyncSnapshot()).demo).toEqual({ owner: claims[0] ? 'owner-one' : 'owner-two', group: real, log, session: { meetingId: 'meeting', step: 'turns', index: 0 } });
  });

  it('rejects a normal recording that tries to enter sample books after the sample claim', async () => {
    const log = await initial(), payment = await add(log, real); await beginSampleBooks(sample, 'owner-one'); const before = await loadSyncSnapshot();
    await expect(appendLog(payment, { group: real })).rejects.toBeInstanceOf(BooksChangedError);
    expect(await loadSyncSnapshot()).toEqual(before);
  });

  it('accepts sample records only from the owner and cannot restore a different owner snapshot', async () => {
    await initial(); await beginSampleBooks(sample, 'owner-one'); const start = await add([], sample, 'start');
    await expect(appendLog(start, { group: sample, sampleOwner: 'owner-two' })).rejects.toBeInstanceOf(BooksChangedError);
    await appendLog(start, { group: sample, sampleOwner: 'owner-one' });
    const before = await loadSyncSnapshot(); expect(await restoreSampleBooks(sample, 'owner-two')).toBe(false);
    expect(await loadSyncSnapshot()).toEqual(before);
  });

  it('rejects a stale sample record after recovery even when group and log head still match', async () => {
    await initial(sample, true); await beginSampleBooks(sample, 'owner-one'); const start = await add([], sample, 'start');
    await restoreSampleBooks(sample); const before = await loadSyncSnapshot();
    await expect(appendLog(start, { group: sample, sampleOwner: 'owner-one' })).rejects.toBeInstanceOf(BooksChangedError);
    expect(await loadSyncSnapshot()).toEqual(before);
  });

  it('rejects a recording from an old group with the same empty log head', async () => {
    await initial(real, true); const start = await add([], real, 'start'); await replaceAll(sample, [], true);
    const before = await loadSyncSnapshot(); await expect(appendLog(start, { group: real })).rejects.toBeInstanceOf(BooksChangedError);
    expect(await loadSyncSnapshot()).toEqual(before);
  });

  it('checks the current chain head as well as the next entry number before a recording', async () => {
    const log = await initial(), payment = { ...await add(log, real), prevHash: '0'.repeat(64) };
    const before = await loadSyncSnapshot(); await expect(appendLog(payment, { group: real })).rejects.toBeInstanceOf(BooksChangedError);
    expect(await loadSyncSnapshot()).toEqual(before);
  });

  it('saves a scoped payment and its next position together and rolls both back on a failed position write', async () => {
    const log = await initial(), payment = await add(log, real), before = await loadSyncSnapshot();
    const put = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      return this.name === 'kv' && key === 'session' ? this.add(value, key) : put.call(this, value, key);
    });
    await expect(appendEntryWithSession(payment, { meetingId: 'meeting', step: 'turns', index: 1 }, { group: real })).rejects.toBeTruthy();
    expect(await loadSyncSnapshot()).toEqual(before); vi.restoreAllMocks();
    await appendEntryWithSession(payment, { meetingId: 'meeting', step: 'turns', index: 1 }, { group: real });
    expect((await loadSyncSnapshot()).log).toEqual([...log, payment]); expect((await loadSyncSnapshot()).session!.index).toBe(1);
  });

  it.each(['begin', 'restore'])('rolls all %s changes back on a synchronous storage exception', async (operation) => {
    await initial(); if (operation === 'restore') await beginSampleBooks(sample, 'owner-one');
    const before = await loadSyncSnapshot(), put = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      if (this.name === 'kv' && key === 'group') throw new DOMException('full', 'QuotaExceededError');
      return put.call(this, value, key);
    });
    await expect(operation === 'begin' ? beginSampleBooks(sample, 'owner-one') : restoreSampleBooks(sample, 'owner-one')).rejects.toBeInstanceOf(StorageFullError);
    expect(await loadSyncSnapshot()).toEqual(before);
  });

  it('restores a snapshot saved by an older version that had no owner field', async () => {
    const log = await initial(); await putKV('demoBackup', { group: real, log, session: null }); await replaceAll(sample, []);
    expect(await restoreSampleBooks(sample)).toBe(true);
    const restored = await loadSyncSnapshot(); expect(restored.group).toEqual(real); expect(restored.log).toEqual(log);
    expect(restored.session).toBeUndefined(); expect(restored.demo).toBeUndefined(); expect(restored.sync).toEqual(cfg);
  });
});
