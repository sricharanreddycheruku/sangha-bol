import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { seal, verifyChain } from '../src/chain';
import { type Entry, replay } from '../src/ledger';
import { sampleGroup } from '../src/sample';
import { adoptBooks, appendLog, delKV, loadAll, putKV, replaceAll } from '../src/store';
import { disableSync, dismissSyncNote, startSync, syncNote, syncStatus, type Engine } from '../src/sync';

const group = sampleGroup(), cfg = { groupId: 'engine001', token: 'engine_token_123456789', code: '654321' };
const vals = (savings: number) => ({ savings, principal: 0, interest: 0, fine: 0 });
const entry = (log: Entry[], type: Entry['type'], member: string | null, values: Record<string, unknown>) => seal(log, {
  id: crypto.randomUUID(), meetingId: 'meeting', time: '2026-11-28', type, member, values, alternatives: [], chosenText: '', mode: 'keypad', corrects: null,
});
async function initial() {
  const log = [await entry([], 'start', null, { date: '2026-11-28' })];
  await replaceAll(group, log); await putKV('sync', cfg);
  return log;
}
const head = (log: Entry[]) => log.at(-1)!.hash;
const response = (log: Entry[]) => Response.json({ backup: { group, log }, head: head(log), count: log.length });
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>((r) => { resolve = r; }); return { promise, resolve }; };
let engine: Engine | undefined;
afterEach(async () => { engine?.stop(); engine = undefined; vi.unstubAllGlobals(); await disableSync(); await delKV('demoBackup'); await delKV('syncReview:' + cfg.groupId); await delKV('syncChecked:' + cfg.groupId); });
const run = () => { engine = startSync({ run: (fn) => fn(), reload: async () => {}, paused: () => false }); return engine; };

describe('sync request races', () => {
  it('makes no sync request while another tab has put the real books aside for a sample', async () => {
    const real = await initial(); await putKV('demoBackup', { group, log: real, session: null });
    const sample = [...real, await entry(real, 'turn', 'm1', vals(999))]; await replaceAll(group, sample);
    const fetch = vi.fn(async (_url: string) => response(real)); vi.stubGlobal('fetch', fetch);
    const e = run(); await vi.waitFor(() => expect(syncStatus()).toBe('paused'));
    expect(fetch).not.toHaveBeenCalled(); expect((await loadAll()).log).toEqual(sample);
    await replaceAll(group, real, true); e.nudge(); await vi.waitFor(() => expect(syncStatus()).toBe('synced'), { timeout: 3000 });
    expect(fetch).toHaveBeenCalledTimes(1); expect(String(fetch.mock.calls[0][0])).toContain('have=' + head(real));
  });

  it('ignores a pending download when a sample starts in another tab before it returns', async () => {
    const base = await initial(), remote = [...base, await entry(base, 'turn', 'm1', vals(100))];
    const pending = deferred<Response>(), entered = deferred<void>(); vi.stubGlobal('fetch', vi.fn(() => { entered.resolve(); return pending.promise; }));
    const e = run(); await entered.promise; await putKV('demoBackup', { group, log: base, session: null });
    pending.resolve(response(remote)); await new Promise((r) => setTimeout(r, 30));
    expect((await loadAll()).log).toEqual(base); e.nudge(); await vi.waitFor(() => expect(syncStatus()).toBe('paused'), { timeout: 3000 });
  });

  it('checks the sample marker inside the adoption transaction even before the books change', async () => {
    const base = await initial(), remote = [...base, await entry(base, 'turn', 'm1', vals(100))];
    await putKV('demoBackup', { group, log: base, session: null });
    expect(await adoptBooks(group, remote, head(base), { group, sync: cfg })).toBe(false);
    expect((await loadAll()).log).toEqual(base);
    await delKV('demoBackup'); expect(await adoptBooks(group, remote, head(base), { group, sync: cfg })).toBe(true);
  });

  it('does not acknowledge a local save made while a matching-head GET was in flight', async () => {
    const base = await initial(), pending = deferred<Response>(), entered = deferred<void>();
    vi.stubGlobal('fetch', vi.fn(() => { entered.resolve(); return pending.promise; }));
    run(); await entered.promise;
    const saved = await entry(base, 'turn', 'm1', vals(100)); await appendLog(saved);
    pending.resolve(response(base));
    await vi.waitFor(() => expect(syncStatus()).toBe('syncing'));
    expect((await loadAll()).log.at(-1)!.id).toBe(saved.id);
  });

  it('turning sync off during a download prevents adoption and late status changes', async () => {
    const base = await initial(), remote = [...base, await entry(base, 'turn', 'm2', vals(200))];
    const pending = deferred<Response>(), entered = deferred<void>();
    vi.stubGlobal('fetch', vi.fn(() => { entered.resolve(); return pending.promise; }));
    run(); await entered.promise; await disableSync(); pending.resolve(response(remote));
    await new Promise((r) => setTimeout(r, 30));
    expect(syncStatus()).toBe('off'); expect((await loadAll()).log).toEqual(base);
  });

  it('stopping the engine aborts the request and ignores its late response', async () => {
    const base = await initial(), pending = deferred<Response>(), entered = deferred<AbortSignal>();
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => { entered.resolve(init.signal!); return pending.promise; }));
    const e = run(), signal = await entered.promise; e.stop();
    expect(signal.aborted).toBe(true); pending.resolve(response(base));
    await new Promise((r) => setTimeout(r, 30)); expect((await loadAll()).log).toEqual(base);
  });

  it('keeps a save made during a merged PUT and converges on retry without duplicates', async () => {
    const base = await initial();
    const mine = [...base, await entry(base, 'turn', 'm1', vals(100))]; await replaceAll(group, mine);
    let remote = [...base, await entry(base, 'turn', 'm2', vals(200))];
    const pending = deferred<Response>(), entered = deferred<void>(); let writes = 0;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== 'PUT') return response(remote);
      remote = JSON.parse(String(init.body)).backup.log;
      if (++writes === 1) { entered.resolve(); return pending.promise; }
      return Response.json({ head: head(remote), count: remote.length });
    }));
    const e = run(); await entered.promise;
    const extra = await entry(mine, 'turn', 'm3', vals(300)); await appendLog(extra);
    pending.resolve(Response.json({ head: head(remote), count: remote.length }));
    await vi.waitFor(() => expect(syncStatus()).toBe('syncing'));
    expect((await loadAll()).log.at(-1)!.id).toBe(extra.id);
    e.nudge(); await vi.waitFor(() => expect(syncStatus()).toBe('synced'), { timeout: 4000 });
    const actual = await loadAll();
    expect(actual.log).toEqual(remote); expect(actual.log).toHaveLength(4);
    expect(new Set(actual.log.map((e) => e.id)).size).toBe(4);
    expect((await verifyChain(actual.log)).ok).toBe(true);
    expect(replay(group, actual.log).meetings[0].totals.savings).toBe(600);
  });

  it('refuses a successful HTTP response that did not acknowledge the submitted books', async () => {
    const base = await initial(), mine = [...base, await entry(base, 'turn', 'm1', vals(100))]; await replaceAll(group, mine);
    const remote = [...base, await entry(base, 'turn', 'm2', vals(200))];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => init?.method === 'PUT'
      ? Response.json({ head: head(base), count: base.length }) : response(remote)));
    run(); await vi.waitFor(() => expect(syncStatus()).toBe('offline'));
    expect((await loadAll()).log).toEqual(mine);
  });

  it('checks group and sync configuration when adopting even if the log head did not change', async () => {
    const base = await initial(), remote = [...base, await entry(base, 'turn', 'm2', vals(200))];
    await putKV('group', { ...group, name: 'Different group' });
    expect(await adoptBooks(group, remote, head(base), { group, sync: cfg })).toBe(false);
    expect((await loadAll()).group!.name).toBe('Different group');
    await putKV('group', group); await putKV('sync', { ...cfg, groupId: 'other0001' });
    expect(await adoptBooks(group, remote, head(base), { group, sync: cfg })).toBe(false);
    expect((await loadAll()).log).toEqual(base);
  });

  it('keeps a merge notice across restart and offline failure until explicitly checked on this device', async () => {
    const base = await initial();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ head: head(base), count: base.length, review: head(base) })));
    run(); await vi.waitFor(() => expect(syncNote()).toBe(true)); engine!.stop();
    await disableSync(); await putKV('sync', cfg);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    run(); await vi.waitFor(() => expect(syncStatus()).toBe('offline')); expect(syncNote()).toBe(true);
    await dismissSyncNote(); expect(syncNote()).toBe(false); engine!.stop();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ head: head(base), count: base.length, review: head(base) })));
    run(); await vi.waitFor(() => expect(syncStatus()).toBe('synced')); expect(syncNote()).toBe(false);
  });

  it('checking one merge does not acknowledge a later merge', async () => {
    const base = await initial(); let remote = base;
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ backup: { group, log: remote }, head: head(remote), count: remote.length, review: head(remote) })));
    const e = run(); await vi.waitFor(() => expect(syncNote()).toBe(true));
    await dismissSyncNote(); expect(syncNote()).toBe(false);
    remote = [...base, await entry(base, 'turn', 'm1', vals(100))];
    e.nudge(); await vi.waitFor(() => expect(syncNote()).toBe(true), { timeout: 3000 });
    await vi.waitFor(() => expect(syncStatus()).toBe('synced'));
    expect((await loadAll()).log).toEqual(remote);
  });

  it('shows a permanent server rejection instead of calling it a network outage', async () => {
    const base = await initial(), mine = [...base, await entry(base, 'turn', 'm1', vals(100))]; await replaceAll(group, mine);
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => init?.method === 'PUT'
      ? Response.json({ error: 'books do not verify' }, { status: 422 }) : response(base)));
    run(); await vi.waitFor(() => expect(syncStatus()).toBe('rejected'));
    expect((await loadAll()).log).toEqual(mine);
  });

  it('keeps local books through a busy server response and retries successfully', async () => {
    const base = await initial(), mine = [...base, await entry(base, 'turn', 'm1', vals(100))]; await replaceAll(group, mine);
    let busy = true, saved = base;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      if (busy) return Response.json({ error: 'sync busy' }, { status: 503, headers: { 'Retry-After': '2' } });
      if (init?.method === 'PUT') { saved = JSON.parse(init.body as string).backup.log; return Response.json({ head: head(saved), count: saved.length }); }
      return response(saved);
    }));
    const e = run(); await vi.waitFor(() => expect(syncStatus()).toBe('busy'));
    expect((await loadAll()).log).toEqual(mine); busy = false; e.nudge();
    await vi.waitFor(() => expect(syncStatus()).toBe('synced'), { timeout: 3000 });
    expect(saved).toEqual(mine); expect((await loadAll()).log).toEqual(mine);
  });

  it('keeps both copies and reports a conflicting entry instead of a network outage', async () => {
    const base = await initial(), mine = [...base, await entry(base, 'turn', 'm1', vals(100))]; await replaceAll(group, mine);
    const remote = [...base, await entry(base, 'turn', 'm2', vals(200))];
    const { hash, prevHash, seq, ...original } = mine.at(-1)!;
    remote.push(await seal(remote, { ...original, chosenText: 'different evidence for same entry' }));
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => { expect(init?.method).not.toBe('PUT'); return response(remote); });
    vi.stubGlobal('fetch', fetch); run();
    await vi.waitFor(() => expect(syncStatus()).toBe('conflict'));
    expect((await loadAll()).log).toEqual(mine);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
