// Live sync of one group's books with other devices through the app's own server (sync.mjs).
// Off until someone turns it on. The server only keeps books whose hash chain holds and that extend what it has.
import { appendCandidate, isHash, makeDelta, prefixHead, matchesSyncSnapshot, parseJoinCode } from '../sync-delta.mjs';
import { GENESIS, groupDigest, verifyBooks } from './chain';
import { type Entry, type Lang } from './ledger';
import { plan, bookVerifier, type Books } from './sync-plan';
import { loadAll, detachSync, adoptBooks, DEMO_BACKUP, attachSync, installBooks, prepareSyncRotation, finishSyncRotation, type StoredSync } from './store';
import { getKV } from './app/prefs';
import { parseBackup, resumeSession } from './reports/restore';

export type SyncCfg = StoredSync;
export type SyncStatus = 'off' | 'synced' | 'syncing' | 'offline' | 'blocked' | 'rotating';

const KEY = 'sync';
const headOf = (log: Entry[]) => (log.length ? log[log.length - 1].hash : GENESIS);
const url = (c: SyncCfg) => `/api/sync/${c.groupId}`;

function randomId(bytes: number): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const getSync = () => getKV<SyncCfg>(KEY);
export const joinCode = (c: SyncCfg) => `${c.groupId}.${c.token}`;
export const joinLink = (c: SyncCfg) => `${location.origin}${location.pathname}#join=${joinCode(c)}`;
export const pendingJoinLink = (c: SyncCfg) => c.pendingToken ? joinLink({ groupId: c.groupId, token: c.pendingToken }) : null;

// status for the chip, plus a short note when this device's last change was set aside
let status: SyncStatus = 'off';
let note = false;
const subs = new Set<() => void>();
const setStatus = (s: SyncStatus, n = note) => { if (s !== status || n !== note) { status = s; note = n; subs.forEach((f) => f()); } };
export const syncStatus = () => status;
export const syncNote = () => note;
export function onSyncStatus(f: () => void): () => void { subs.add(f); return () => { subs.delete(f); }; }

async function put(c: SyncCfg, b: Books, signal?: AbortSignal): Promise<Response> {
  return fetch(url(c), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000), body: JSON.stringify({ token: c.token, backup: { group: b.group, log: b.log } }) });
}

async function pushDelta(c: SyncCfg, b: Books, baseCount: number, baseHead: string, setup: string, signal: AbortSignal): Promise<Response> {
  const delta = makeDelta(b.log, baseCount, baseHead);
  if (!delta) throw new Error('Cannot append to a different prefix');
  const r = await fetch(url(c), { method: 'PATCH', cache: 'no-store', headers: {
    Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json'
  }, signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]), body: JSON.stringify({ ...delta, setup }) });
  return r.status === 405 ? put(c, b, signal) : r;
}

async function acknowledged(r: Response, b: Books): Promise<boolean> {
  try {
    const j = await r.json();
    return matchesSyncSnapshot(j, b.log.length, headOf(b.log), await groupDigest(b.group));
  } catch { return false; }
}

/** Turns sync on for this phone's books. Resolves false when the server could not take them. */
export async function enableSync(): Promise<SyncCfg | null> {
  const d = await loadAll();
  if (!d.group || d.demoActive) return null;
  if (d.sync) return d.sync;
  const c = { groupId: randomId(9), token: randomId(16) };
  try {
    if (!(await verifyBooks(d.group, d.log)).ok) return null;
    const books = { group: d.group, log: d.log };
    const r = await put(c, books);
    if (!r.ok || !(await acknowledged(r, books))) return null;
  } catch { return null; }
  try { if (!(await attachSync(d, c))) return null; } catch { return null; }
  setStatus('synced', false);
  return c;
}

/** Revoke old invites without replacing any ledger entries. Safe to retry
 * after a timeout or browser restart because the new token is durable first. */
export async function rotateSync(expected: SyncCfg): Promise<boolean> {
  try {
    const pending = await prepareSyncRotation(expected, expected.pendingToken ?? randomId(32));
    if (!pending?.pendingToken) return false;
    setStatus('rotating');
    const r = await fetch(url(pending) + '/rotate', { method: 'POST', cache: 'no-store',
      headers: { Authorization: 'Bearer ' + pending.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: pending.pendingToken }), signal: AbortSignal.timeout(12000) });
    if (!r.ok || (await r.json()).rotated !== true) return false;
    if (await finishSyncRotation(pending)) { setStatus('syncing'); return true; }
    const current = await getSync();
    return current?.groupId === pending.groupId && current.token === pending.pendingToken && !current.pendingToken;
  } catch { return false; }
}

export async function disableSync(expected?: SyncCfg): Promise<boolean> {
  const config = expected ?? await getSync();
  if (config && !(await detachSync(config))) return false;
  setStatus('off', false);
  return true;
}
/** Reset the display after a transaction has already removed its connection. Never delete a new one. */
export async function refreshSyncStatus() {
  if (!(await getSync())) setStatus('off', false);
}

export { plan } from './sync-plan';

export interface Engine { nudge(): void; stop(): void }

/**
 * Pulls every 2 s and pushes 500 ms after a save.
 * run: runs a change in the app's save queue. reload: re-reads the books after they were replaced. paused: sample meeting on.
 */
export function startSync(o: { run(fn: () => Promise<void>): Promise<unknown>; reload(): Promise<void>; paused(): boolean }): Engine {
  let busy = false, stopped = false, timer: ReturnType<typeof setTimeout> | null = null;
  const lifetime = new AbortController();
  const verifyLocal = bookVerifier();
  let failures = 0, nextAllowed = 0;
  const resetBackoff = () => { failures = 0; nextAllowed = 0; };
  const succeed = (n = note) => { resetBackoff(); setStatus('synced', n); };
  const fail = (s: SyncStatus) => { nextAllowed = Date.now() + Math.min(30000, 2000 * 2 ** Math.min(++failures, 4)); setStatus(s); };
  const httpStatus = (code: number): SyncStatus => code === 429 || code >= 500 ? 'offline' : 'blocked';

  const active = async (c: SyncCfg) => {
    if (stopped || o.paused()) return false;
    const [current, demo] = await Promise.all([getSync(), getKV(DEMO_BACKUP)]);
    return !demo && !stopped && !o.paused() && !current?.pendingToken && current?.groupId === c.groupId && current?.token === c.token;
  };
  const adopt = async (c: SyncCfg, local: Books, books: Books, recover = false) => {
    let applied = false;
    await o.run(async () => {
      if (!(await active(c))) return;
      applied = await adoptBooks(books.group, books.log, { ...c, head: headOf(local.log), local, recover, session: resumeSession(books.group, books.log) });
      if (applied) await o.reload();
    });
    return applied;
  };

  const settle = async (c: SyncCfg, local: Books, server: Books, deltaSupported = false) => {
    const p = await plan(local, server);
    if (!(await active(c))) return;
    if (p.act === 'adopt') {
      if (await adopt(c, local, p.books!, p.lost)) {
        if (await active(c)) succeed(p.lost ? true : note);
      }
      return;
    }
    if (p.act === 'same') { succeed(); return; }
    const send = p.books ?? local;
    const r = deltaSupported && makeDelta(send.log, server.log.length, headOf(server.log))
      ? await pushDelta(c, send, server.log.length, headOf(server.log), await groupDigest(server.group), lifetime.signal)
      : await put(c, send, lifetime.signal);
    if (!(await active(c))) return;
    if (r.status === 409) return; // the other device pushed first; the next round merges again
    if (!r.ok) { fail(httpStatus(r.status)); return; }
    if (!(await acknowledged(r, send))) { fail('blocked'); return; }
    if (p.books && !(await adopt(c, local, p.books))) return;
    if (await active(c)) succeed();
  };

  const tick = async () => {
    if (busy || stopped || o.paused() || Date.now() < nextAllowed) return;
    busy = true;
    let cfg: SyncCfg | undefined;
    try {
      cfg = await getSync();
      const c = cfg;
      if (stopped || o.paused()) return;
      if (!c) { setStatus('off', false); resetBackoff(); return; }
      if (c.pendingToken) { setStatus('rotating'); resetBackoff(); return; }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) { fail('offline'); return; }
      const d = await loadAll();
      if (!d.group || d.demoActive || !(await active(c))) return;
      const local = { group: d.group, log: d.log };
      const localOK = await verifyLocal(local);
      const setup = localOK ? await groupDigest(d.group) : null;
      if (!(await active(c))) return;
      // A corrupt entry can retain its old head. Ask for the full remote books
      // rather than accepting a head-only acknowledgment for unverified data.
      const query = localOK ? `?have=${headOf(d.log)}&setup=${setup}&delta=1&count=${d.log.length}` : '';
      const r = await fetch(url(c) + query, { cache: 'no-store', headers: { Authorization: `Bearer ${c.token}` }, signal: AbortSignal.any([AbortSignal.timeout(12000), lifetime.signal]) });
      if (!(await active(c))) return;
      if (r.status === 404) {
        if (!localOK) { fail('blocked'); return; }
        setStatus('syncing');
        const p = await put(c, local, lifetime.signal);
        if (!await active(c)) return;
        if (!p.ok) { fail(httpStatus(p.status)); return; }
        const confirmed = await acknowledged(p, local);
        if (await active(c)) confirmed ? succeed() : fail('blocked');
        return;
      }
      if (!r.ok) { fail(httpStatus(r.status)); return; }
      let j = await r.json();
      if (!(await active(c))) return;
      const deltaSupported = j.protocol === 1;
      if (localOK && matchesSyncSnapshot(j, d.log.length, headOf(d.log), setup!, deltaSupported)) { succeed(); return; }
      setStatus('syncing');
      if (localOK && deltaSupported && j.probe === true && j.setup === setup && isHash(j.head) &&
          j.count < d.log.length && prefixHead(d.log, j.count) === j.head) {
        const pushed = await pushDelta(c, local, j.count, j.head, setup!, lifetime.signal);
        if (!(await active(c))) return;
        if (pushed.status === 409) return;
        if (!pushed.ok) { fail(httpStatus(pushed.status)); return; }
        if (!(await acknowledged(pushed, local))) { fail('blocked'); return; }
        if (await active(c)) succeed();
        return;
      }
      // A divergent chain needs the complete remote history for the conflict planner.
      if (deltaSupported && j.probe === true) {
        const full = await fetch(url(c), { cache: 'no-store', headers: { Authorization: 'Bearer ' + c.token },
          signal: AbortSignal.any([AbortSignal.timeout(12000), lifetime.signal]) });
        if (!(await active(c))) return;
        if (!full.ok) { fail(httpStatus(full.status)); return; }
        j = await full.json();
      }
      let remote: Books;
      try {
        if (j.delta !== undefined) {
          if (!localOK || !deltaSupported || j.setup !== setup || j.backup) throw new Error('Unexpected delta');
          const log = appendCandidate(d.log, j.delta);
          if (!log) throw new Error('Invalid delta prefix');
          remote = await parseBackup(JSON.stringify({ group: local.group, log }));
        } else remote = await parseBackup(JSON.stringify(j.backup));
        if (headOf(remote.log) !== j.head || remote.log.length !== j.count || (j.setup !== undefined && j.setup !== await groupDigest(remote.group))) throw new Error('Inconsistent sync response');
      } catch { if (await active(c)) fail('blocked'); return; }
      if (!(await active(c))) return;
      if (!localOK) {
        if (await adopt(c, local, { ...remote, group: { ...remote.group, lang: local.group.lang } }, true) && await active(c)) succeed(true);
        return;
      }
      await settle(c, local, remote, deltaSupported);
    } catch {
      if (cfg && await active(cfg).catch(() => false)) fail('offline');
    } finally { busy = false; }
  };

  const online = () => { resetBackoff(); void tick(); };
  globalThis.addEventListener?.('online', online);
  const every = setInterval(tick, 2000);
  tick();
  return {
    nudge() { if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; tick(); }, 500); },
    stop() { stopped = true; lifetime.abort(); globalThis.removeEventListener?.('online', online); clearInterval(every); if (timer) clearTimeout(timer); },
  };
}

/** Reads a join code or link: "<groupId>.<token>". */
export function readCode(text: string): SyncCfg | null {
  return parseJoinCode(text);
}

/** Takes the books from the link and turns sync on here. Resolves false when the code or the server failed. */
export async function joinFromCode(code: string, lang?: Lang): Promise<boolean> {
  const c = readCode(code);
  if (!c) return false;
  let books: Books;
  try {
    const expected = await loadAll();
    if (expected.demoActive) return false;
    const r = await fetch(url(c), { cache: 'no-store', headers: { Authorization: `Bearer ${c.token}` }, signal: AbortSignal.timeout(12000) });
    if (!r.ok) return false;
    const response = await r.json();
    books = await parseBackup(JSON.stringify(response.backup));
    if (response.count !== books.log.length || response.head !== headOf(books.log) || (response.setup !== undefined && response.setup !== await groupDigest(books.group))) return false;
    const group = lang ? { ...books.group, lang } : books.group;
    const ok = await installBooks(group, books.log, resumeSession(group, books.log), expected, c);
    if (ok) setStatus('synced', false);
    return ok;
  } catch { return false; }
}
