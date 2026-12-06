// Live sync of one group's books with other devices through the app's own server (sync.mjs).
// Off until someone turns it on. The server only keeps books whose hash chain holds and that extend what it has.
import { GENESIS, groupDigest, seal, verifyBooks } from './chain';
import { type Entry, type Group, type Lang, replay } from './ledger';
import { loadAll, putKV, adoptBooks, loadSyncSnapshot, loadSyncControl, joinBooks, saveSyncConfig, StorageFullError, type Session, type SyncSnapshot } from './store';
import { getKV } from './app/prefs';
import { parseBackup } from './reports/restore';

export interface SyncCfg { groupId: string; token: string; code?: string }
export type SyncStatus = 'off' | 'synced' | 'syncing' | 'offline' | 'busy' | 'paused' | 'needsServer' | 'wrongCode' | 'codeLimit' | 'storage' | 'rejected' | 'conflict';
interface Books { group: Group; log: Entry[] }
export class SyncConflictError extends Error {}

const KEY = 'sync';
const headOf = (log: Entry[]) => (log.length ? log[log.length - 1].hash : GENESIS);
const url = (c: SyncCfg) => `/api/sync/${c.groupId}`;

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return '{' + Object.keys(obj).sort().map((key) => JSON.stringify(key) + ':' + canonical(obj[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

const identity = (e: Entry) => {
  const { hash: _hash, prevHash: _prev, seq: _seq, corrects: _corrects, ...body } = e;
  return canonical(body);
};
const turnKey = (e: Entry) => JSON.stringify([e.meetingId, e.member]);

function randomId(bytes: number): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const getSync = () => getKV<SyncCfg>(KEY);
export const joinCode = (c: SyncCfg) => `${c.groupId}.${c.token}`;
export const joinLink = (c: SyncCfg) => `${location.origin}${location.pathname}#join=${joinCode(c)}`;
export type SyncIssue = 'fail' | 'wrongCode' | 'codeLimit' | 'needsServer' | 'localChanged' | 'storage' | 'saveFailed' | 'rejected' | 'serverBusy' | 'sampleRunning';
let issue: SyncIssue = 'fail';
export const syncIssue = () => issue;
const responseIssue = (r: Response): SyncIssue => r.status === 403 ? 'wrongCode' : r.status === 429 ? 'codeLimit' : r.status === 503 ? 'serverBusy' : [413, 422, 507].includes(r.status) ? 'rejected' : 'fail';
const timeout = (signal?: AbortSignal) => signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000);
async function hasServer(signal?: AbortSignal): Promise<boolean> {
  const r = await fetch('/api/sync/status', { cache: 'no-store', signal: timeout(signal) });
  const j = r.ok && r.headers.get('content-type')?.includes('application/json') ? await r.json() : null;
  if (j?.sync === true && j.protocol === 2) return true;
  issue = 'needsServer';
  return false;
}

// status for the chip, plus a review note when concurrent entries affected the same meeting
let status: SyncStatus = 'off';
let note = false;
const subs = new Set<() => void>();
const setStatus = (s: SyncStatus, n = note) => { if (s !== status || n !== note) { status = s; note = n; subs.forEach((f) => f()); } };
export const syncStatus = () => status;
export const syncNote = () => note;
export function onSyncStatus(f: () => void): () => void { subs.add(f); return () => { subs.delete(f); }; }

const reviewKey = (c: SyncCfg) => 'syncReview:' + c.groupId;
const checkedKey = (c: SyncCfg) => 'syncChecked:' + c.groupId;
function reviewMarker(remote: unknown): string | undefined {
  if (remote === undefined || remote === null) return undefined;
  if (typeof remote !== 'string' || !/^[0-9a-f]{64}$/.test(remote)) throw new Error('bad review marker');
  return remote;
}
async function reviewPending(c: SyncCfg, remote?: unknown): Promise<boolean> {
  const marker = reviewMarker(remote);
  let last = await getKV<string>(reviewKey(c));
  if (marker && marker !== last) { await putKV(reviewKey(c), marker); last = marker; }
  return !!last && last !== await getKV<string>(checkedKey(c));
}

/** A review acknowledgement belongs to this device and this particular merge, never a future one. */
export async function dismissSyncNote(): Promise<void> {
  const c = await getSync(); if (!c) return;
  try {
    const last = await getKV<string>(reviewKey(c));
    if (last) await putKV(checkedKey(c), last);
    if (JSON.stringify(await getSync()) === JSON.stringify(c)) setStatus(status, await reviewPending(c));
  } catch { setStatus('storage'); }
}

async function put(c: SyncCfg, b: Books, signal?: AbortSignal, review = false): Promise<Response> {
  return fetch(url(c), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: c.token, code: c.code, review, backup: { group: b.group, log: b.log } }), signal: timeout(signal) });
}

async function confirms(r: Response, books: Books, onReview?: (marker: unknown) => Promise<void>): Promise<boolean> {
  if (!r.headers.get('content-type')?.includes('application/json')) return false;
  const j = await r.json();
  if (j.head !== headOf(books.log) || j.count !== books.log.length) return false;
  await onReview?.(j.review); return true;
}

const errorStatus = (r: Response): SyncStatus => r.status === 403 ? 'wrongCode' : r.status === 429 ? 'codeLimit' : r.status === 503 ? 'busy' : [413, 422, 507].includes(r.status) ? 'rejected' : 'offline';

/** Turns sync on for this phone's books. Resolves false when the server could not take them. */
export async function enableSync(): Promise<SyncCfg | null> {
  issue = 'fail';
  let d: SyncSnapshot;
  try { d = await loadSyncSnapshot(); } catch (e) { issue = e instanceof StorageFullError ? 'storage' : 'saveFailed'; return null; }
  if (!d.group) return null;
  if (d.demo !== undefined) { issue = 'sampleRunning'; return null; }
  if (d.sync) return d.sync as SyncCfg;
  const c = { groupId: randomId(9), token: randomId(16), code: String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0') };
  try {
    if (!(await hasServer())) return null;
    const r = await put(c, { group: d.group, log: d.log });
    if (!r.ok) { issue = responseIssue(r); return null; }
    if (!(await confirms(r, { group: d.group, log: d.log }))) { issue = 'needsServer'; return null; }
  } catch { return null; }
  try {
    if (!(await saveSyncConfig(c, d))) { issue = 'localChanged'; return null; }
  } catch (e) { issue = e instanceof StorageFullError ? 'storage' : 'saveFailed'; return null; }
  setStatus('synced', false);
  return c;
}

export async function disableSync() { await saveSyncConfig(null); setStatus('off', false); }

/**
 * What to do with the server's copy. Pure, so it is tested without a server.
 * Entries keep their ids across resealing, so retrying an offline suffix never counts it twice.
 * Concurrent turns for one member are linked as corrections, with a review notice on the chip.
 */
export async function plan(local: Books, server: Books): Promise<{ act: 'same' | 'push' | 'adopt'; books?: Books; lost?: boolean }> {
  if (!(await verifyBooks(local.group, local.log)).ok || !(await verifyBooks(server.group, server.log)).ok
    || await groupDigest(local.group) !== await groupDigest(server.group)) throw new SyncConflictError('books do not verify');
  const a = local.log, b = server.log;
  let k = 0;
  while (k < a.length && k < b.length && a[k].hash === b[k].hash) k++;
  if (k === a.length && k === b.length) return { act: 'same' };
  if (k === b.length) return { act: 'push' };
  const group = { ...server.group, lang: local.group.lang };
  if (k === a.length) return { act: 'adopt', books: { group, log: b } };
  const ours = a.slice(k);
  const closed = new Set(b.filter((e) => e.type === 'close').map((e) => e.meetingId));
  const log = b.slice();
  const ids = new Map(b.map((e) => [e.id, e]));
  const turns = new Map(b.filter((e) => e.type === 'turn').map((e) => [turnKey(e), e]));
  const sameCorrection = (incoming: Entry, recorded: Entry) => {
    if (incoming.corrects === recorded.corrects) return true;
    if (incoming.type !== 'turn' || recorded.corrects === null) return false;
    let id: string | null = recorded.corrects;
    const visited = new Set<string>();
    while (id && !visited.has(id)) {
      visited.add(id);
      const older = ids.get(id);
      if (!older || older.type !== 'turn' || turnKey(older) !== turnKey(recorded)) return false;
      if (incoming.corrects === null || incoming.corrects === id) return true;
      id = older.corrects;
    }
    return false;
  };
  let review = false;
  for (const e of ours) {
    const existing = ids.get(e.id);
    if (existing) {
      // Resealing may extend the correction chain. It must never change amounts or the input evidence.
      if (identity(existing) !== identity(e) || !sameCorrection(e, existing)) throw new SyncConflictError('entry id collision');
      continue;
    }
    const { hash: _h, prevHash: _p, seq: _s, ...body } = e;
    const previous = turns.get(turnKey(e));
    if (e.type === 'turn' && previous && body.corrects !== previous.id) {
      body.corrects = previous.id;
      review = true;
    }
    if (closed.has(e.meetingId)) review = true;
    // A repeated start for the same meeting cannot reset the replay's meeting view.
    if (e.type === 'start' && log.some((t) => t.type === 'start' && t.meetingId === e.meetingId)) throw new SyncConflictError('meeting id collision');
    const added = await seal(log, body);
    log.push(added); ids.set(e.id, added);
    if (e.type === 'turn') turns.set(turnKey(e), added);
  }
  replay(group, log);
  return { act: log.length === b.length ? 'adopt' : 'push', books: { group, log }, lost: review };
}

export interface Engine { nudge(): void; stop(): void }

/**
 * Pulls every 2 s and pushes 500 ms after a save.
 * run: runs a change in the app's save queue. reload: re-reads the books after they were replaced. paused: sample meeting on.
 */
export function startSync(o: { run(fn: () => Promise<void>): Promise<unknown>; reload(): Promise<void>; paused(): boolean }): Engine {
  let busy = false, stopped = false, timer: ReturnType<typeof setTimeout> | null = null;
  const controller = new AbortController();
  const active = async (c: SyncCfg) => {
    const current = await loadSyncControl();
    return !stopped && !o.paused() && current.demo === undefined && JSON.stringify(current.sync) === JSON.stringify(c);
  };
  const acknowledge = async (c: SyncCfg, head: string) => {
    const current = await loadAll();
    if (await active(c)) setStatus(headOf(current.log) === head ? 'synced' : 'syncing');
  };
  const review = async (c: SyncCfg, marker?: unknown) => {
    const pending = await reviewPending(c, marker);
    if (await active(c)) setStatus(status, pending);
  };

  const adopt = (c: SyncCfg, local: Books, books: Books) => o.run(async () => {
    if (!(await active(c))) return;
    if (!(await adoptBooks(books.group, books.log, headOf(local.log), { group: local.group, sync: c }))) return;
    await o.reload();
  });

  const settle = async (c: SyncCfg, local: Books, server: Books) => {
    const p = await plan(local, server);
    if (!(await active(c))) return;
    if (p.act === 'adopt') { await adopt(c, local, p.books!); await acknowledge(c, headOf(p.books!.log)); return; }
    if (p.act === 'same') { await acknowledge(c, headOf(local.log)); return; }
    const send = p.books ?? local;
    const r = await put(c, send, controller.signal, !!p.books);
    if (!(await active(c))) return;
    if (r.status === 409) return; // the other device pushed first; the next round merges again
    if (!r.ok) { setStatus(errorStatus(r)); return; }
    if (!(await confirms(r, send, (marker) => review(c, marker)))) { setStatus('offline'); return; }
    if (!(await active(c))) return;
    if (p.books) await adopt(c, local, p.books);
    await acknowledge(c, headOf(send.log));
  };

  const tick = async () => {
    if (busy || stopped) return;
    busy = true;
    let c: SyncCfg | undefined;
    try {
      const d = await loadSyncSnapshot();
      c = d.sync as SyncCfg | undefined;
      if (!c) { setStatus('off', false); return; }
      if (o.paused() || d.demo !== undefined) { setStatus('paused', false); return; }
      await review(c);
      if (!d.group) return;
      const local = { group: d.group, log: d.log };
      const r = await fetch(`${url(c)}?have=${headOf(d.log)}`, { cache: 'no-store', headers: { Authorization: `Bearer ${c.token}`, 'X-Group-Code': c.code ?? '' }, signal: timeout(controller.signal) });
      if (!(await active(c))) return;
      if (r.status === 404) {
        if (!(await hasServer(controller.signal))) { if (await active(c)) setStatus('needsServer'); return; }
        if (!(await active(c))) return;
        setStatus('syncing'); const p = await put(c, local, controller.signal);
        if (!(await active(c))) return;
        if (p.ok && await confirms(p, local, (marker) => review(c!, marker))) await acknowledge(c, headOf(local.log)); else setStatus(errorStatus(p));
        return;
      }
      if (!r.ok) { setStatus(errorStatus(r)); return; }
      if (!r.headers.get('content-type')?.includes('application/json')) { setStatus('needsServer'); return; }
      const j = await r.json();
      await review(c, j.review);
      if (j.head === headOf(d.log) && j.count === d.log.length) { await acknowledge(c, j.head); return; }
      setStatus('syncing');
      const server = await parseBackup(JSON.stringify(j.backup));
      await settle(c, local, server);
    } catch (e) { if (c && await active(c).catch(() => false)) setStatus(e instanceof StorageFullError ? 'storage' : e instanceof SyncConflictError ? 'conflict' : 'offline'); } finally { busy = false; }
  };

  const every = setInterval(tick, 2000);
  tick();
  return {
    nudge() { if (status === 'synced') setStatus('syncing'); if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; tick(); }, 500); },
    stop() { stopped = true; controller.abort(); clearInterval(every); if (timer) clearTimeout(timer); },
  };
}

/** Digits from a local keyboard or individual digit words, including a leading zero. */
export function normalizeGroupCode(text: string): string | null {
  if (text.length > 128) return null;
  const digits = text.normalize('NFKC').trim().toLowerCase().replace(/[౦-౯०-९]/g, (c) =>
    String(c.charCodeAt(0) - (c >= '౦' && c <= '౯' ? '౦'.charCodeAt(0) : '०'.charCodeAt(0))));
  const plain = digits.replace(/[\s,-]/g, '');
  if (/^\d{4,6}$/.test(plain)) return plain;
  const words = [
    ['zero', 'oh', 'sunna', 'సున్నా', 'సున్న', 'shunya', 'शून्य'],
    ['one', 'okati', 'ఒకటి', 'ek', 'एक'], ['two', 'rendu', 'రెండు', 'do', 'दो'],
    ['three', 'moodu', 'మూడు', 'teen', 'तीन'], ['four', 'nalugu', 'నాలుగు', 'నాల్గు', 'chaar', 'char', 'चार'],
    ['five', 'aidu', 'ఐదు', 'paanch', 'panch', 'पाँच', 'पांच'], ['six', 'aaru', 'ఆరు', 'chhe', 'छह', 'छः'],
    ['seven', 'yedu', 'ఏడు', 'saat', 'सात'], ['eight', 'enimidi', 'ఎనిమిది', 'aath', 'आठ'],
    ['nine', 'tommidi', 'తొమ్మిది', 'nau', 'नौ'],
  ];
  const parts = digits.split(/[\s,-]+/);
  if (parts.length < 4 || parts.length > 6) return null;
  const code = parts.map((part) => /^\d$/.test(part) ? part : String(words.findIndex((list) => list.includes(part)))).join('');
  return /^\d{4,6}$/.test(code) ? code : null;
}

/** Reads an exact invite or the join parameter (fragment or query) of a copied HTTP link. */
export function readCode(text: string): SyncCfg | null {
  if (text.length > 2048) return null;
  let invite = text.trim();
  try {
    const link = new URL(invite);
    if (!['http:', 'https:'].includes(link.protocol)) return null;
    invite = new URLSearchParams(link.hash.slice(1)).get('join') ?? link.searchParams.get('join') ?? '';
  } catch { /* a bare invite has no URL scheme */ }
  const m = /^([A-Za-z0-9_-]{8,64})\.([A-Za-z0-9_-]{16,128})$/.exec(invite);
  return m ? { groupId: m[1], token: m[2] } : null;
}

/** Takes the books from the link and turns sync on here. Resolves false when the code or the server failed. */
export async function joinFromCode(code: string, lang?: Lang, groupCode = '', expected?: { group?: Group; log: Entry[] }): Promise<boolean> {
  issue = 'fail';
  const normalized = normalizeGroupCode(groupCode);
  if (!normalized) { issue = 'wrongCode'; return false; }
  const c = readCode(code);
  if (!c) return false;
  c.code = normalized;
  let books: Books;
  let marker: string | undefined;
  let before: SyncSnapshot;
  try {
    before = await loadSyncSnapshot();
    if (expected && JSON.stringify([before.group, before.log]) !== JSON.stringify([expected.group, expected.log])) { issue = 'localChanged'; return false; }
    if (!(await hasServer())) return false;
    const r = await fetch(url(c), { cache: 'no-store', headers: { Authorization: `Bearer ${c.token}`, 'X-Group-Code': c.code }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) { issue = responseIssue(r); return false; }
    const j = await r.json(); marker = reviewMarker(j.review);
    books = await parseBackup(JSON.stringify(j.backup));
  } catch { return false; }
  // carry on where the meeting is: the first member not yet marked, else the first without a turn
  const r = replay(books.group, books.log);
  const open = r.meetings.find((m) => !m.locked);
  let session: Session | null = null;
  if (open) {
    const ms = books.group.members;
    const un = ms.findIndex((m) => !open.attendance[m.id] && !r.members[m.id]?.exited);
    const present = ms.filter((m) => open.attendance[m.id] === 'present');
    const next = present.findIndex((m) => !open.turns[m.id]);
    session = un >= 0 ? { meetingId: open.id, step: 'rollcall', index: un }
      : next >= 0 ? { meetingId: open.id, step: 'turns', index: next } : { meetingId: open.id, step: 'loans', index: 0 };
  }
  let pending = false;
  try {
    pending = marker ? marker !== await getKV<string>(checkedKey(c)) : await reviewPending(c);
    if (!(await joinBooks(lang ? { ...books.group, lang } : books.group, books.log, c, session, before, marker ? { key: reviewKey(c), head: marker } : undefined))) { issue = 'localChanged'; return false; }
  } catch (e) { issue = e instanceof StorageFullError ? 'storage' : 'saveFailed'; return false; }
  setStatus('synced', pending);
  return true;
}
