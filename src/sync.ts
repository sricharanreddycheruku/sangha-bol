// Live sync of one group's books with other devices through the app's own server (sync.mjs).
// Off until someone turns it on. The server only keeps books whose hash chain holds and that extend what it has.
import { checkMeetingEvents } from '../meeting-rules.mjs';
import { GENESIS, seal, hashEntry, groupDigest } from './chain';
import { type Entry, type Group, type Lang, replay } from './ledger';
import { loadAll, detachSync, adoptBooks, DEMO_BACKUP, attachSync, installBooks } from './store';
import { getKV } from './app/prefs';
import { parseBackup, resumeSession } from './reports/restore';

export interface SyncCfg { groupId: string; token: string }
export type SyncStatus = 'off' | 'synced' | 'syncing' | 'offline';
interface Books { group: Group; log: Entry[] }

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

// status for the chip, plus a short note when this device's last change was set aside
let status: SyncStatus = 'off';
let note = false;
const subs = new Set<() => void>();
const setStatus = (s: SyncStatus, n = note) => { if (s !== status || n !== note) { status = s; note = n; subs.forEach((f) => f()); } };
export const syncStatus = () => status;
export const syncNote = () => note;
export function onSyncStatus(f: () => void): () => void { subs.add(f); return () => { subs.delete(f); }; }

async function put(c: SyncCfg, b: Books): Promise<Response> {
  return fetch(url(c), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(12000), body: JSON.stringify({ token: c.token, backup: { group: b.group, log: b.log } }) });
}

/** Turns sync on for this phone's books. Resolves false when the server could not take them. */
export async function enableSync(): Promise<SyncCfg | null> {
  const d = await loadAll();
  if (!d.group || d.demoActive) return null;
  if (d.sync) return d.sync;
  const c = { groupId: randomId(9), token: randomId(16) };
  try {
    const r = await put(c, { group: d.group, log: d.log });
    if (!r.ok) return null;
  } catch { return null; }
  try { if (!(await attachSync(d, c))) return null; } catch { return null; }
  setStatus('synced', false);
  return c;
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

/**
 * What to do with the server's copy. Pure, so it is tested without a server.
 * same: nothing. push: the server is behind, send ours. adopt: take theirs (lost: some of our entries were set aside).
 */
export async function plan(local: Books, server: Books): Promise<{ act: 'same' | 'push' | 'adopt'; books?: Books; lost?: boolean }> {
  const a = local.log, b = server.log;
  const group = { ...server.group, lang: local.group.lang };
  if (await groupDigest(local.group) !== await groupDigest(server.group)) {
    return { act: 'adopt', books: { group, log: b }, lost: true };
  }
  let k = 0;
  while (k < a.length && k < b.length && a[k].hash === b[k].hash) k++;
  if (k === a.length && k === b.length) return { act: 'same' };
  if (k === b.length) return { act: 'push' };
  if (k === a.length) return { act: 'adopt', books: { group, log: b } };
  // both sides added entries: put ours after theirs when they do not touch the same thing
  const theirs = b.slice(k), ours: Entry[] = [];
  const remoteIds = new Map(b.map((e) => [e.id, e]));
  // A prior push may have reached the server just before its response was lost.
  // A resealed entry retains its ID and payload but has different chain fields.
  for (const e of a.slice(k)) {
    const existing = remoteIds.get(e.id);
    if (!existing) { ours.push(e); continue; }
    const { hash: _h, prevHash: _p, seq: _s, ...body } = e;
    if (await hashEntry({ ...body, seq: existing.seq, prevHash: existing.prevHash }) !== existing.hash) {
      return { act: 'adopt', books: { group, log: b }, lost: true };
    }
  }
  if (!ours.length) return { act: 'adopt', books: { group, log: b } };
  const closed = new Set(b.filter((e) => e.type === 'close').map((e) => e.meetingId));
  const clash = (e: Entry) => e.type === 'start' || e.type === 'close' || closed.has(e.meetingId)
    || theirs.some((t) => t.meetingId !== e.meetingId || t.type === 'start'
      || (t.member === e.member && (t.type === e.type || t.type === 'attendance' || e.type === 'attendance' || t.type === 'loan' || e.type === 'loan'))
      || (e.corrects !== null && t.corrects === e.corrects));
  if (ours.some(clash)) return { act: 'adopt', books: { group, log: b }, lost: true };
  const log = b.slice();
  for (const e of ours) {
    const { hash: _h, prevHash: _p, seq: _s, ...body } = e;
    log.push(await seal(log, body));
  }
  if (!checkMeetingEvents(log).ok) return { act: 'adopt', books: { group, log: b }, lost: true };
  try { replay(group, log); } catch { return { act: 'adopt', books: { group, log: b }, lost: true }; }
  return { act: 'push', books: { group, log } };
}

export interface Engine { nudge(): void; stop(): void }

/**
 * Pulls every 2 s and pushes 500 ms after a save.
 * run: runs a change in the app's save queue. reload: re-reads the books after they were replaced. paused: sample meeting on.
 */
export function startSync(o: { run(fn: () => Promise<void>): Promise<unknown>; reload(): Promise<void>; paused(): boolean }): Engine {
  let busy = false, stopped = false, timer: ReturnType<typeof setTimeout> | null = null;

  const active = async (c: SyncCfg) => {
    if (stopped || o.paused()) return false;
    const [current, demo] = await Promise.all([getSync(), getKV(DEMO_BACKUP)]);
    return !demo && !stopped && !o.paused() && current?.groupId === c.groupId && current?.token === c.token;
  };
  const adopt = async (c: SyncCfg, base: string, books: Books, recover = false) => {
    let applied = false;
    await o.run(async () => {
      if (!(await active(c))) return;
      applied = await adoptBooks(books.group, books.log, { ...c, head: base, recover });
      if (applied) await o.reload();
    });
    return applied;
  };

  const settle = async (c: SyncCfg, local: Books, server: Books) => {
    const p = await plan(local, server);
    if (!(await active(c))) return;
    if (p.act === 'adopt') {
      if (await adopt(c, headOf(local.log), p.books!, p.lost)) {
        if (await active(c)) setStatus('synced', p.lost ? true : note);
      }
      return;
    }
    if (p.act === 'same') { setStatus('synced'); return; }
    const send = p.books ?? local;
    const r = await put(c, send);
    if (!(await active(c))) return;
    if (r.status === 409) return; // the other device pushed first; the next round merges again
    if (!r.ok) { setStatus('offline'); return; }
    if (p.books && !(await adopt(c, headOf(local.log), p.books))) return;
    if (await active(c)) setStatus('synced');
  };

  const tick = async () => {
    if (busy || stopped || o.paused()) return;
    busy = true;
    try {
      const c = await getSync();
      if (stopped || o.paused()) return;
      if (!c) { setStatus('off', false); return; }
      const d = await loadAll();
      if (!d.group || d.demoActive) return;
      const local = { group: d.group, log: d.log };
      if (!(await active(c))) return;
      const setup = await groupDigest(d.group);
      if (!(await active(c))) return;
      const r = await fetch(`${url(c)}?have=${headOf(d.log)}&setup=${setup}`, { cache: 'no-store', headers: { Authorization: `Bearer ${c.token}` }, signal: AbortSignal.timeout(12000) });
      if (!(await active(c))) return;
      if (r.status === 404) { setStatus('syncing'); const p = await put(c, local); if (await active(c)) setStatus(p.ok ? 'synced' : 'offline'); return; }
      if (!r.ok) { setStatus('offline'); return; }
      const j = await r.json();
      if (j.head === headOf(d.log) && !j.backup && (j.setup === undefined || j.setup === setup)) { setStatus('synced'); return; }
      setStatus('syncing');
      const server = await parseBackup(JSON.stringify(j.backup));
      await settle(c, local, server);
    } catch { if (!stopped && !o.paused() && await getSync().catch(() => undefined)) setStatus('offline'); } finally { busy = false; }
  };

  const every = setInterval(tick, 2000);
  tick();
  return {
    nudge() { if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; tick(); }, 500); },
    stop() { stopped = true; clearInterval(every); if (timer) clearTimeout(timer); },
  };
}

/** Reads a join code or link: "<groupId>.<token>". */
export function readCode(text: string): SyncCfg | null {
  const m = /([A-Za-z0-9_-]{8,64})\.([A-Za-z0-9_-]{16,128})\s*$/.exec(text.trim());
  return m ? { groupId: m[1], token: m[2] } : null;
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
    books = await parseBackup(JSON.stringify((await r.json()).backup));
    const group = lang ? { ...books.group, lang } : books.group;
    const ok = await installBooks(group, books.log, resumeSession(group, books.log), expected, c);
    if (ok) setStatus('synced', false);
    return ok;
  } catch { return false; }
}
