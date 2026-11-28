import { openDB, type IDBPDatabase, type IDBPTransaction } from 'idb';
import type { Entry, Group, Lang } from './ledger';
import { GENESIS } from './chain';

export interface Session { meetingId: string; step: 'rollcall' | 'turns' | 'loans' | 'close'; index: number }
export interface Settings { synonyms: string }
export interface StoredSync { groupId: string; token: string; pendingToken?: string }

let dbp: Promise<IDBPDatabase> | null = null;
const db = () => (dbp ??= openDB('sangha-bol', 1, {
  upgrade(d) { d.createObjectStore('kv'); d.createObjectStore('log', { keyPath: 'seq' }); },
}));

export class StorageFullError extends Error {}

async function guard<T>(p: Promise<T>): Promise<T> {
  try { return await p; } catch (e) {
    if (e instanceof DOMException && e.name === 'QuotaExceededError') throw new StorageFullError('storage full');
    throw e;
  }
}

export async function loadAll() {
  const d = await db();
  const tx = d.transaction(['kv', 'log'], 'readonly');
  const kv = tx.objectStore('kv');
  const [group, session, settings, log, demo, sync] = await Promise.all([
    kv.get('group') as Promise<Group | undefined>,
    kv.get('session') as Promise<Session | undefined>,
    kv.get('settings') as Promise<Settings | undefined>,
    tx.objectStore('log').getAll() as Promise<Entry[]>,
    kv.get(DEMO_BACKUP),
    kv.get('sync') as Promise<StoredSync | undefined>,
    tx.done,
  ]);
  return { group, session, settings: settings ?? { synonyms: '' }, log, demoActive: !!demo, sync };
}
export const putKV = async (k: string, v: unknown) => guard((await db()).put('kv', v, k));
export const delKV = async (k: string) => (await db()).delete('kv', k);
// other tabs of the app on the same phone hear about every write, so none keeps working on old books
const chan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('sangha-bol') : null;
const tell = () => { try { chan?.postMessage('changed'); } catch { /* channel closed */ } };
/** Calls cb when another tab saved something. Returns the stop function. */
export function onOtherTab(cb: () => void): () => void {
  if (!chan) return () => {};
  const f = () => cb();
  chan.addEventListener('message', f);
  return () => chan.removeEventListener('message', f);
}

/** Atomically append a contiguous batch and optionally its next UI cursor.
 * No write begins until the whole batch and the stored context are checked. */
export async function appendEntries(entries: readonly Entry[], session?: Session | null, expected?: WriteContext) {
  if (!entries.length) throw new Error('Empty ledger batch');
  const tx = (await db()).transaction(['kv', 'log'], 'readwrite');
  const kv = tx.objectStore('kv'), logs = tx.objectStore('log');
  const last = (await logs.openCursor(null, 'prev'))?.value as Entry | undefined;
  if (expected && !(await contextMatches(kv, expected))) { await tx.done; throw new Error('Group changed in another tab'); }
  let seq = last ? last.seq + 1 : 0, prev = last?.hash ?? GENESIS;
  for (const e of entries) {
    if (e.seq !== seq || e.prevHash !== prev) {
      await tx.done; throw new Error('Ledger changed in another tab or invalid batch');
    }
    seq++; prev = e.hash;
  }
  const writes: Promise<unknown>[] = entries.map(e => logs.add(e));
  if (session !== undefined) writes.push(session ? kv.put(session, 'session') : kv.delete('session'));
  await guard(Promise.all([...writes, tx.done]));
  tell();
}

export async function appendEntryWithSession(e: Entry, session: Session | null, expected?: WriteContext) {
  await appendEntries([e], session, expected);
}

export async function appendLog(e: Entry, expected?: WriteContext) {
  await appendEntries([e], undefined, expected);
}
/** Key that holds the real books while the sample meeting runs. */
export const DEMO_BACKUP = 'demoBackup';
interface DemoSnapshot { group: Group | null; log: Entry[]; session: Session | null }

/** The original books and the sample swap must commit together, or not at all. */
export async function beginDemo(sample: Group): Promise<boolean> {
  const tx = (await db()).transaction(['kv', 'log'], 'readwrite');
  const kv = tx.objectStore('kv'), logs = tx.objectStore('log');
  const [group, log, session, previous] = await Promise.all([
    kv.get('group') as Promise<Group | undefined>,
    logs.getAll() as Promise<Entry[]>,
    kv.get('session') as Promise<Session | undefined>,
    kv.get(DEMO_BACKUP),
  ]);
  if (previous) { await tx.done; return false; }
  const snapshot: DemoSnapshot = { group: group ?? null, log, session: session ?? null };
  await guard(Promise.all([
    kv.put(snapshot, DEMO_BACKUP), logs.clear(), kv.put(sample, 'group'), kv.delete('session'), tx.done,
  ]));
  tell();
  return true;
}

/** Restore the original group, ledger and meeting cursor in the same transaction. */
export async function endDemo(fallback: Group): Promise<boolean> {
  const tx = (await db()).transaction(['kv', 'log'], 'readwrite');
  const kv = tx.objectStore('kv'), logs = tx.objectStore('log');
  const b = await kv.get(DEMO_BACKUP) as DemoSnapshot | undefined;
  if (!b) { await tx.done; return false; }
  await guard(Promise.all([
    logs.clear(), ...b.log.map((e) => logs.add(e)),
    kv.put(b.group ?? fallback, 'group'), b.session ? kv.put(b.session, 'session') : kv.delete('session'),
    kv.delete(DEMO_BACKUP), tx.done,
  ]));
  tell();
  return true;
}

/** Swap the books in one transaction. clearDemo also drops the books set aside for the sample meeting (a restore must win over them). */
export async function replaceAll(group: Group, log: Entry[], clearDemo = false, detachSync = clearDemo) {
  const d = await db();
  const tx = d.transaction(['kv', 'log'], 'readwrite');
  // queue every write in the one transaction; waiting for each request in turn is slow with a long log
  const logs = tx.objectStore('log'), kv = tx.objectStore('kv');
  await Promise.all([
    logs.clear(), ...log.map((e) => logs.add(e)),
    kv.put(group, 'group'), kv.delete('session'), clearDemo ? kv.delete(DEMO_BACKUP) : null,
    detachSync ? kv.delete('sync') : null,
    tx.done,
  ]);
  tell();
}

export interface SyncRecovery { group: Group; log: Entry[]; savedAt: string }
export const SYNC_RECOVERY = 'syncRecovery';
type BookSnapshot = Pick<Awaited<ReturnType<typeof loadAll>>, 'group' | 'log' | 'sync'>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Disconnect only the specific connection displayed in the UI. */
export async function detachSync(expected: StoredSync): Promise<boolean> {
  const tx = (await db()).transaction('kv', 'readwrite');
  const current = await tx.store.get('sync') as StoredSync | undefined;
  if (!same(current, expected)) { await tx.done; return false; }
  await guard(Promise.all([tx.store.delete('sync'), tx.done]));
  tell();
  return true;
}

/** Persist the new secret before contacting the server. Another tab must not
 * start a competing rotation or discard the secret after a lost response. */
export async function prepareSyncRotation(expected: StoredSync, token: string): Promise<StoredSync | null> {
  const tx = (await db()).transaction('kv', 'readwrite');
  const [current, demo] = await Promise.all([tx.store.get('sync') as Promise<StoredSync | undefined>, tx.store.get(DEMO_BACKUP)]);
  if (demo || !same(current, expected)) { await tx.done; return null; }
  if (current?.pendingToken) { await tx.done; return current; }
  const pending = { ...expected, pendingToken: token };
  await guard(Promise.all([tx.store.put(pending, 'sync'), tx.done]));
  tell();
  return pending;
}
export async function finishSyncRotation(expected: StoredSync): Promise<boolean> {
  if (!expected.pendingToken) return false;
  const tx = (await db()).transaction('kv', 'readwrite');
  const current = await tx.store.get('sync') as StoredSync | undefined;
  if (!same(current, expected)) { await tx.done; return false; }
  await guard(Promise.all([tx.store.put({ groupId: expected.groupId, token: expected.pendingToken }, 'sync'), tx.done]));
  tell();
  return true;
}

/** Remove only the explicitly selected recovery snapshot, preserving new copies added in other tabs. */
export async function removeRecovery(expected: SyncRecovery): Promise<boolean> {
  const tx = (await db()).transaction('kv', 'readwrite');
  const rows = (await tx.store.get(SYNC_RECOVERY) as SyncRecovery[] | undefined) ?? [];
  const i = rows.findIndex((row) => same(row, expected));
  if (i < 0) { await tx.done; return false; }
  const rest = rows.filter((_, j) => j !== i);
  await guard(Promise.all([rest.length ? tx.store.put(rest, SYNC_RECOVERY) : tx.store.delete(SYNC_RECOVERY), tx.done]));
  tell();
  return true;
}

export interface WriteContext { group: Group; demo: boolean }
const setupOf = (g: Group) => { const { lang: _lang, ...setup } = g; return setup; };

async function contextMatches(kv: { get(key: string): Promise<unknown> }, expected: WriteContext) {
  const [group, demo] = await Promise.all([kv.get('group') as Promise<Group | undefined>, kv.get(DEMO_BACKUP)]);
  return !!group && same(setupOf(group), setupOf(expected.group)) && !!demo === expected.demo;
}

/** Language changes cannot resurrect a group replaced by another tab. */
export async function updateGroupLanguage(expected: WriteContext, lang: Lang): Promise<boolean> {
  const tx = (await db()).transaction('kv', 'readwrite');
  const kv = tx.store;
  if (!(await contextMatches(kv, expected))) { await tx.done; return false; }
  const current = await kv.get('group') as Group;
  await guard(Promise.all([kv.put({ ...current, lang }, 'group'), tx.done]));
  tell();
  return true;
}

/** Do not overwrite another group's meeting cursor after a remote restore. */
export async function saveSession(session: Session | null, expected: WriteContext, head: string): Promise<boolean> {
  const tx = (await db()).transaction(['kv', 'log'], 'readwrite');
  const kv = tx.objectStore('kv'), logs = tx.objectStore('log');
  const last = (await logs.openCursor(null, 'prev'))?.value as Entry | undefined;
  if (!(await contextMatches(kv, expected)) || (last?.hash ?? GENESIS) !== head) { await tx.done; return false; }
  await guard(Promise.all([session ? kv.put(session, 'session') : kv.delete('session'), tx.done]));
  return true;
}


/** Compare the local books that were visible when the network operation began. */
async function connectionSnapshot(tx: IDBPTransaction<unknown, ['kv', 'log'], 'readwrite'>, expected: BookSnapshot) {
  const kv = tx.objectStore('kv'), logs = tx.objectStore('log');
  const [group, log, config, demo] = await Promise.all([
    kv.get('group') as Promise<Group | undefined>, logs.getAll() as Promise<Entry[]>,
    kv.get('sync') as Promise<StoredSync | undefined>, kv.get(DEMO_BACKUP),
  ]);
  return { group, log, matches: !demo && same(group, expected.group) && same(config, expected.sync)
    && same(log, expected.log) };
}

/** Attach a server connection only if the books that were uploaded still match. */
export async function attachSync(expected: BookSnapshot, config: StoredSync): Promise<boolean> {
  const tx = (await db()).transaction(['kv', 'log'], 'readwrite');
  const old = await connectionSnapshot(tx, expected);
  if (!old.matches || expected.sync) { await tx.done; return false; }
  await guard(Promise.all([tx.objectStore('kv').put(config, 'sync'), tx.done]));
  tell();
  return true;
}

/** Atomically join or restore a different ledger; keep the previous books for recovery. */
export async function installBooks(group: Group, log: Entry[], session: Session | null, expected: BookSnapshot, config?: StoredSync): Promise<boolean> {
  const tx = (await db()).transaction(['kv', 'log'], 'readwrite');
  const old = await connectionSnapshot(tx, expected);
  if (!old.matches || expected.sync?.pendingToken) { await tx.done; return false; }
  const kv = tx.objectStore('kv'), logs = tx.objectStore('log');
  const writes: Promise<unknown>[] = [];
  if (old.group && (!same(old.group, group) || !same(old.log, log))) {
    const recoveries = await kv.get(SYNC_RECOVERY) as SyncRecovery[] | undefined;
    writes.push(kv.put([...(recoveries ?? []), { group: old.group, log: old.log, savedAt: new Date().toISOString() }], SYNC_RECOVERY));
  }
  await guard(Promise.all([...writes, logs.clear(), ...log.map((e) => logs.add(e)), kv.put(group, 'group'),
    session ? kv.put(session, 'session') : kv.delete('session'),
    config ? kv.put(config, 'sync') : kv.delete('sync'), tx.done]));
  tell();
  return true;
}


/** Sync: compare the actual stored head and connection inside the write transaction.
 * Preserve a complete local backup before replacing a divergent ledger. */
export async function adoptBooks(group: Group, log: Entry[], expected?: { head: string; groupId: string; token: string; recover?: boolean; local?: { group: Group; log: Entry[] }; session?: Session | null }): Promise<boolean> {
  const tx = (await db()).transaction(['kv', 'log'], 'readwrite');
  const logs = tx.objectStore('log'), kv = tx.objectStore('kv');
  const writes: Promise<unknown>[] = [];
  if (expected) {
    const [old, oldGroup, cfg, recoveries, demo] = await Promise.all([
      logs.getAll() as Promise<Entry[]>, kv.get('group') as Promise<Group | undefined>,
      kv.get('sync') as Promise<StoredSync | undefined>,
      kv.get(SYNC_RECOVERY) as Promise<SyncRecovery[] | undefined>,
      kv.get(DEMO_BACKUP),
    ]);
    if (demo || !oldGroup || (old.at(-1)?.hash ?? GENESIS) !== expected.head || cfg?.groupId !== expected.groupId || cfg?.token !== expected.token || cfg?.pendingToken
      || (expected.local && (!same(oldGroup, expected.local.group) || !same(old, expected.local.log)))) {
      await tx.done;
      return false;
    }
    if (expected.session !== undefined) writes.push(expected.session ? kv.put(expected.session, 'session') : kv.delete('session'));
    if (expected.recover) writes.push(kv.put([...(recoveries ?? []), { group: oldGroup, log: old, savedAt: new Date().toISOString() }], SYNC_RECOVERY));
  }
  await guard(Promise.all([...writes, logs.clear(), ...log.map((e) => logs.add(e)), kv.put(group, 'group'), tx.done]));
  tell();
  return true;
}

/** Demo only: change one saved amount without re-hashing, as someone editing the phone data would. */
export async function tamperOne(): Promise<boolean> {
  const d = await db();
  const turns = ((await d.getAll('log')) as Entry[]).filter((e) => e.type === 'turn');
  const e = turns[turns.length - 1];
  if (!e) return false;
  await d.put('log', { ...e, values: { ...e.values, savings: Number(e.values.savings) + 500 } });
  return true;
}
