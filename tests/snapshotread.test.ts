import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { groupDigest, seal, verifyBooks } from '../src/chain';
import type { Group } from '../src/ledger';
import { sampleGroup } from '../src/sample';
import { loadAll, putKV, replaceAll } from '../src/store';

afterEach(() => vi.restoreAllMocks());

describe('screen snapshots during a sync replacement', () => {
  it.each(['same group', 'different group'])('keeps group, log and meeting position from one snapshot during a replacement with the %s', async (operation) => {
    const original: Group = { ...sampleGroup(), name: 'Original group', sample: false };
    const incoming: Group = operation === 'same group' ? original : { ...original, name: 'Incoming group' };
    const start = async (group: Group, meetingId: string) => seal([], {
      id: crypto.randomUUID(), time: '2026-11-28T10:00:00Z', meetingId, type: 'start', member: null,
      values: { date: '2026-11-28', groupHash: await groupDigest(group) }, alternatives: [], chosenText: '', mode: 'keypad', corrects: null,
    });
    const oldLog = [await start(original, 'old-meeting')], newLog = [await start(incoming, 'new-meeting')];
    const oldSession = { meetingId: 'old-meeting', step: 'rollcall', index: 2 };
    const newSession = { meetingId: 'new-meeting', step: 'turns', index: 0 };
    const oldSettings = { synonyms: 'old phrase' }, newSettings = { synonyms: 'new phrase' };
    await replaceAll(original, oldLog, true); await putKV('session', oldSession); await putKV('settings', oldSettings);
    let queued = false, finish!: () => void, fail!: (e: unknown) => void;
    const replaced = new Promise<void>((resolve, reject) => { finish = resolve; fail = reject; });
    const get = IDBObjectStore.prototype.get;
    vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (this: IDBObjectStore, key: IDBValidKey | IDBKeyRange) {
      const request = get.call(this, key);
      if (!queued && this.name === 'kv' && key === 'group') {
        queued = true;
        request.addEventListener('success', () => {
          // Queue a competing tab's atomic replacement immediately after the first read completes.
          const tx = this.transaction.db.transaction(['kv', 'log'], 'readwrite');
          tx.oncomplete = finish; tx.onabort = () => fail(tx.error);
          const kv = tx.objectStore('kv'), logs = tx.objectStore('log');
          logs.clear(); for (const entry of newLog) logs.add(entry);
          kv.put(incoming, 'group'); kv.put(newSession, 'session'); kv.put(newSettings, 'settings');
        }, { once: true });
      }
      return request;
    });
    const observed = await loadAll(); await replaced;
    expect(queued).toBe(true);
    expect(observed).toEqual({ group: original, log: oldLog, session: oldSession, settings: oldSettings });
    expect((await verifyBooks(observed.group!, observed.log)).ok).toBe(true);
    expect(await loadAll()).toEqual({ group: incoming, log: newLog, session: newSession, settings: newSettings });
  });
});
