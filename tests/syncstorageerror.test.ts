import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { seal } from '../src/chain';
import type { Entry } from '../src/ledger';
import { sampleGroup } from '../src/sample';
import { adoptBooks, joinBooks, loadSyncSnapshot, putKV, replaceAll, saveSyncConfig, StorageFullError } from '../src/store';

const group = sampleGroup(), cfg = { groupId: 'storage01', token: 'storage_token_123456789', code: '654321' };
async function initial() {
  const log: Entry[] = [];
  for (const savings of [0, 233]) log.push(await seal(log, {
    id: crypto.randomUUID(), meetingId: 'meeting', time: '2026-11-28', type: savings ? 'turn' : 'start', member: savings ? 'm1' : null,
    values: savings ? { savings, principal: 0, interest: 0, fine: 0 } : { date: '2026-11-28' }, alternatives: [], chosenText: '', mode: 'keypad', corrects: null,
  }));
  await replaceAll(group, log.slice(0, 1), true); await putKV('sync', cfg);
  await putKV('session', { meetingId: 'meeting', step: 'turns', index: 0 });
  return { before: await loadSyncSnapshot(), log };
}
function fullAt(keyToFail: string) {
  const put = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
    if (this.name === 'kv' && key === keyToFail) throw new DOMException('full', 'QuotaExceededError');
    return put.call(this, value, key);
  });
}
afterEach(() => vi.restoreAllMocks());

describe('sync transactions with synchronous storage failures', () => {
  it('rolls a downloaded ledger back when storing the group throws after the ledger writes were queued', async () => {
    const { before, log } = await initial(); fullAt('group');
    await expect(adoptBooks(group, log, before.log.at(-1)!.hash, { group, sync: cfg })).rejects.toBeInstanceOf(StorageFullError);
    expect(await loadSyncSnapshot()).toEqual(before);
    vi.restoreAllMocks(); expect(await adoptBooks(group, log, before.log.at(-1)!.hash, { group, sync: cfg })).toBe(true);
    expect((await loadSyncSnapshot()).log).toEqual(log);
  });

  it.each(['group', 'sync', 'session', 'syncReview:storage01'])('keeps books, credentials, position and held sample when a join throws at %s', async (key) => {
    const { log } = await initial(); await putKV('demoBackup', { group, log: [], session: null });
    const before = await loadSyncSnapshot(), marker = { key: 'syncReview:storage01', head: log.at(-1)!.hash };
    fullAt(key);
    await expect(joinBooks({ ...group, name: 'Incoming group' }, log, { ...cfg, code: '123456' }, { meetingId: 'meeting', step: 'loans', index: 0 }, before, marker)).rejects.toBeInstanceOf(StorageFullError);
    expect(await loadSyncSnapshot()).toEqual(before);
  });

  it('aborts queued join writes when dropping the held sample throws synchronously', async () => {
    const { log } = await initial(); await putKV('demoBackup', { group, log: [], session: null }); const before = await loadSyncSnapshot();
    const remove = IDBObjectStore.prototype.delete;
    vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(function (this: IDBObjectStore, key: IDBValidKey | IDBKeyRange) {
      if (this.name === 'kv' && key === 'demoBackup') throw new DOMException('unavailable', 'UnknownError');
      return remove.call(this, key);
    });
    await expect(joinBooks(group, log, cfg, null, before)).rejects.toBeTruthy(); expect(await loadSyncSnapshot()).toEqual(before);
  });

  it('reports synchronous storage exhaustion when saving sync settings and permits retry', async () => {
    const { before } = await initial(); fullAt('sync');
    await expect(saveSyncConfig({ ...cfg, code: '123456' }, before)).rejects.toBeInstanceOf(StorageFullError);
    expect(await loadSyncSnapshot()).toEqual(before); vi.restoreAllMocks();
    expect(await saveSyncConfig({ ...cfg, code: '123456' }, before)).toBe(true);
  });
});
