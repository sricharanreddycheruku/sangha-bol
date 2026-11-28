import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GENESIS, seal } from '../src/chain';
import { sampleGroup } from '../src/sample';
import { appendLog, delKV, loadSyncSnapshot, putKV, replaceAll, saveSyncConfig } from '../src/store';
import { disableSync, enableSync, getSync, joinFromCode, syncIssue } from '../src/sync';

const group = sampleGroup();
const cfg = { groupId: 'enabled01', token: 'enabled_token_123456789', code: '123456' };
const begin = async () => { await disableSync(); await replaceAll(group, [], true); };
const deferred = <T>() => { let resolve!: (v: T) => void; const promise = new Promise<T>((r) => { resolve = r; }); return { promise, resolve }; };
afterEach(async () => { vi.unstubAllGlobals(); await disableSync(); });

describe('turning sync on atomically', () => {
  it.each(['group', 'sync', 'session', 'demoBackup'])('keeps a newer %s value instead of activating a stale upload', async (key) => {
    await begin(); const before = await loadSyncSnapshot();
    await putKV(key, key === 'group' ? { ...group, name: 'New books' } : { changed: key });
    const newer = await loadSyncSnapshot();
    expect(await saveSyncConfig(cfg, before)).toBe(false);
    expect(await loadSyncSnapshot()).toEqual(newer);
  });

  it('keeps a payment saved while the initial upload was pending and asks for a retry', async () => {
    await begin(); const entered = deferred<void>(), pending = deferred<Response>();
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/sync/status') return Response.json({ sync: true, protocol: 2 });
      entered.resolve(); return pending.promise;
    }));
    const enabling = enableSync(); await entered.promise;
    const entry = await seal([], { id: 'start', meetingId: 'meeting', time: '2026-11-28', type: 'start', member: null,
      values: { date: '2026-11-28' }, alternatives: [], chosenText: '', mode: 'keypad', corrects: null });
    await appendLog(entry); pending.resolve(Response.json({ head: GENESIS, count: 0 }));
    expect(await enabling).toBeNull(); expect(syncIssue()).toBe('localChanged');
    expect(await getSync()).toBeUndefined(); expect((await loadSyncSnapshot()).log).toEqual([entry]);
  });

  it('lets only one of two simultaneous uploads install its credentials', async () => {
    await begin(); const uploads = deferred<void>(), release = deferred<void>(); let count = 0;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/sync/status') return Response.json({ sync: true, protocol: 2 });
      if (++count === 2) uploads.resolve(); await release.promise;
      return Response.json({ head: GENESIS, count: 0 });
    }));
    const first = enableSync(), second = enableSync(); await uploads.promise; release.resolve();
    const results = await Promise.all([first, second]);
    expect(results.filter(Boolean)).toHaveLength(1); expect(await getSync()).toEqual(results.find(Boolean));
  });

  it('returns already active credentials without uploading a second group', async () => {
    await begin(); await saveSyncConfig(cfg); const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    expect(await enableSync()).toEqual(cfg); expect(fetch).not.toHaveBeenCalled();
  });

  it('does not create a shared copy of sample books while the original books are held aside', async () => {
    await begin(); await putKV('demoBackup', { group, log: [], session: null }); const before = await loadSyncSnapshot();
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    try { expect(await enableSync()).toBeNull(); expect(syncIssue()).toBe('sampleRunning'); expect(fetch).not.toHaveBeenCalled(); expect(await loadSyncSnapshot()).toEqual(before); }
    finally { await delKV('demoBackup'); }
  });

  it.each(['enable', 'join'])('explains a busy server during %s without enabling sync or changing books', async (action) => {
    await begin(); const before = await loadSyncSnapshot();
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url === '/api/sync/status'
      ? Response.json({ sync: true, protocol: 2 }) : Response.json({ error: 'sync busy' }, { status: 503 })));
    if (action === 'enable') expect(await enableSync()).toBeNull();
    else expect(await joinFromCode(`${cfg.groupId}.${cfg.token}`, 'en', cfg.code)).toBe(false);
    expect(syncIssue()).toBe('serverBusy'); expect(await loadSyncSnapshot()).toEqual(before);
  });
});
