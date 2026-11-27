// Live sync of one group's books with other devices through the app's own server (sync.mjs).
// Off until someone turns it on. The server only keeps books whose hash chain holds and that extend what it has.
import { GENESIS, seal } from './chain';
import { type Entry, type Group, type Lang, replay } from './ledger';
import { loadAll, putKV, delKV, adoptBooks } from './store';
import { getKV } from './app/prefs';
import { parseBackup, restoreBackup } from './reports/restore';

export interface SyncCfg { groupId: string; token: string; code?: string }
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
export const joinLink = (c: SyncCfg) => `${location.origin}${location.pathname}?join=${joinCode(c)}`;
export type SyncIssue = 'fail' | 'wrongCode' | 'codeLimit' | 'needsServer';
let issue: SyncIssue = 'fail';
export const syncIssue = () => issue;
const responseIssue = (r: Response): SyncIssue => r.status === 403 ? 'wrongCode' : r.status === 429 ? 'codeLimit' : 'fail';

// status for the chip, plus a short note when this device's last change was set aside
let status: SyncStatus = 'off';
let note = false;
const subs = new Set<() => void>();
const setStatus = (s: SyncStatus, n = note) => { if (s !== status || n !== note) { status = s; note = n; subs.forEach((f) => f()); } };
export const syncStatus = () => status;
export const syncNote = () => note;
export function onSyncStatus(f: () => void): () => void { subs.add(f); return () => { subs.delete(f); }; }

async function put(c: SyncCfg, b: Books): Promise<Response> {
  return fetch(url(c), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: c.token, code: c.code, backup: { group: b.group, log: b.log } }) });
}

/** Turns sync on for this phone's books. Resolves false when the server could not take them. */
export async function enableSync(): Promise<SyncCfg | null> {
  const d = await loadAll();
  if (!d.group) return null;
  const c = { groupId: randomId(9), token: randomId(16), code: String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0') };
  try {
    const r = await put(c, { group: d.group, log: d.log });
    if (!r.ok) return null;
  } catch { return null; }
  await putKV(KEY, c);
  setStatus('synced', false);
  return c;
}

export async function disableSync() { await delKV(KEY); setStatus('off', false); }

/**
 * What to do with the server's copy. Pure, so it is tested without a server.
 * same: nothing. push: the server is behind, send ours. adopt: take theirs (lost: some of our entries were set aside).
 */
export async function plan(local: Books, server: Books): Promise<{ act: 'same' | 'push' | 'adopt'; books?: Books; lost?: boolean }> {
  const a = local.log, b = server.log;
  let k = 0;
  while (k < a.length && k < b.length && a[k].hash === b[k].hash) k++;
  if (k === a.length && k === b.length) return { act: 'same' };
  if (k === b.length) return { act: 'push' };
  const group = { ...server.group, lang: local.group.lang };
  if (k === a.length) return { act: 'adopt', books: { group, log: b } };
  // both sides added entries: put ours after theirs when they do not touch the same thing
  const theirs = b.slice(k), ours = a.slice(k);
  const closed = new Set(b.filter((e) => e.type === 'close').map((e) => e.meetingId));
  const clash = (e: Entry) => e.type === 'start' || closed.has(e.meetingId)
    || theirs.some((t) => (t.type === e.type && t.member === e.member && t.meetingId === e.meetingId) || (e.corrects !== null && t.corrects === e.corrects));
  if (ours.some(clash)) return { act: 'adopt', books: { group, log: b }, lost: true };
  const log = b.slice();
  for (const e of ours) {
    const { hash: _h, prevHash: _p, seq: _s, ...body } = e;
    log.push(await seal(log, body));
  }
  try { replay(group, log); } catch { return { act: 'adopt', books: { group, log: b }, lost: true }; }
  return { act: 'push', books: { group, log } };
}

export interface Engine { nudge(): void; stop(): void }

/**
 * Pulls every 2 s and pushes 500 ms after a save.
 * run: runs a change in the app's save queue. reload: re-reads the books after they were replaced. paused: sample meeting on.
 */
export function startSync(o: { run(fn: () => Promise<void>): Promise<unknown>; reload(): Promise<void>; paused(): boolean }): Engine {
  let busy = false, timer: ReturnType<typeof setTimeout> | null = null;

  const adopt = (base: string, books: Books) => o.run(async () => {
    const d = await loadAll();
    if (headOf(d.log) !== base) return; // something was saved meanwhile; the next round sees it
    await adoptBooks(books.group, books.log);
    await o.reload();
  });

  const settle = async (c: SyncCfg, local: Books, server: Books) => {
    const p = await plan(local, server);
    if (p.lost) setStatus(status, true);
    if (p.act === 'adopt') { await adopt(headOf(local.log), p.books!); setStatus('synced'); return; }
    if (p.act === 'same') { setStatus('synced'); return; }
    const send = p.books ?? local;
    const r = await put(c, send);
    if (r.status === 409) return; // the other device pushed first; the next round merges again
    if (!r.ok) { setStatus('offline'); return; }
    if (p.books) await adopt(headOf(local.log), p.books);
    setStatus('synced');
  };

  const tick = async () => {
    if (busy || o.paused()) return;
    const c = await getSync();
    if (!c) { setStatus('off', false); return; }
    busy = true;
    try {
      const d = await loadAll();
      if (!d.group) return;
      const local = { group: d.group, log: d.log };
      const r = await fetch(`${url(c)}?token=${encodeURIComponent(c.token)}&have=${headOf(d.log)}`, { cache: 'no-store', headers: { 'X-Group-Code': c.code ?? '' } });
      if (r.status === 404) { setStatus('syncing'); const p = await put(c, local); setStatus(p.ok ? 'synced' : 'offline'); return; }
      if (!r.ok) { setStatus('offline'); return; }
      const j = await r.json();
      if (j.head === headOf(d.log)) { setStatus('synced'); return; }
      setStatus('syncing');
      const server = await parseBackup(JSON.stringify(j.backup));
      await settle(c, local, server);
    } catch { setStatus('offline'); } finally { busy = false; }
  };

  const every = setInterval(tick, 2000);
  tick();
  return {
    nudge() { if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; tick(); }, 500); },
    stop() { clearInterval(every); if (timer) clearTimeout(timer); },
  };
}

/** Reads a join code or link: "<groupId>.<token>". */
export function readCode(text: string): SyncCfg | null {
  const m = /([A-Za-z0-9_-]{8,64})\.([A-Za-z0-9_-]{16,128})\s*$/.exec(text.trim());
  return m ? { groupId: m[1], token: m[2] } : null;
}

/** Takes the books from the link and turns sync on here. Resolves false when the code or the server failed. */
export async function joinFromCode(code: string, lang?: Lang, groupCode = ''): Promise<boolean> {
  issue = 'fail';
  if (!/^\d{4,6}$/.test(groupCode.trim())) { issue = 'wrongCode'; return false; }
  const c = readCode(code);
  if (!c) return false;
  c.code = groupCode.trim();
  let books: Books;
  try {
    const r = await fetch(`${url(c)}?token=${encodeURIComponent(c.token)}`, { cache: 'no-store', headers: { 'X-Group-Code': c.code } });
    if (!r.ok) { issue = responseIssue(r); return false; }
    books = await parseBackup(JSON.stringify((await r.json()).backup));
  } catch { return false; }
  await restoreBackup({ group: lang ? { ...books.group, lang } : books.group, log: books.log });
  // carry on where the meeting is: the first member not yet marked, else the first without a turn
  const open = replay(books.group, books.log).meetings.find((m) => !m.locked);
  if (open) {
    const ms = books.group.members;
    const un = ms.findIndex((m) => !open.attendance[m.id]);
    const present = ms.filter((m) => open.attendance[m.id] === 'present');
    const next = present.findIndex((m) => !open.turns[m.id]);
    await putKV('session', un >= 0 ? { meetingId: open.id, step: 'rollcall', index: un } : { meetingId: open.id, step: 'turns', index: Math.max(0, next) });
  }
  await putKV(KEY, c);
  return true;
}
