import { openDB, type IDBPDatabase } from 'idb';
import type { Entry, Group } from './ledger';
import { currentDb } from './groups';

export interface Session { meetingId: string; step: 'rollcall' | 'turns' | 'loans' | 'close'; index: number }
export interface Settings { synonyms: string }

let dbp: Promise<IDBPDatabase> | null = null;
const db = () => (dbp ??= openDB(currentDb(), 1, {
  upgrade(d) { d.createObjectStore('kv'); d.createObjectStore('log', { keyPath: 'seq' }); },
}));

export class StorageFullError extends Error {}
export class BooksChangedError extends Error {}
export interface AppendScope { group: Group; sampleOwner?: string }

/** Drain rejected requests too, including writes queued before a synchronous exception. */
async function abortWrites(tx: { abort(): void; done: Promise<unknown> }, pending: Promise<unknown>[], error: unknown): Promise<never> {
  try { tx.abort(); } catch { /* already finished */ }
  await Promise.allSettled([...pending, tx.done]);
  if (error instanceof DOMException && error.name === 'QuotaExceededError') throw new StorageFullError('storage full');
  throw error;
}

async function guard<T>(p: Promise<T>): Promise<T> {
  try { return await p; } catch (e) {
    if (e instanceof DOMException && e.name === 'QuotaExceededError') throw new StorageFullError('storage full');
    throw e;
  }
}

export async function loadAll() {
  // A sync adoption or join cannot split the group, ledger and saved meeting position across reads.
  const tx = (await db()).transaction(['kv', 'log'], 'readonly'), kv = tx.objectStore('kv');
  const [group, session, settings, log] = await Promise.all([
    kv.get('group'), kv.get('session'), kv.get('settings'), tx.objectStore('log').getAll(), tx.done,
  ]);
  return {
    group: group as Group | undefined,
    session: session as Session | undefined,
    settings: (settings as Settings | undefined) ?? { synonyms: '' },
    log: log as Entry[],
  };
}
export const putKV = async (k: string, v: unknown) => guard((await db()).put('kv', v, k));
export const delKV = async (k: string) => (await db()).delete('kv', k);
// other tabs of the app on the same phone hear about every write, so none keeps working on old books
const chan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(currentDb()) : null;
const tell = () => { try { chan?.postMessage('changed'); } catch { /* channel closed */ } };
/** Calls cb when another tab saved something. Returns the stop function. */
export function onOtherTab(cb: () => void): () => void {
  if (!chan) return () => {};
  const f = () => cb();
  chan.addEventListener('message', f);
  return () => chan.removeEventListener('message', f);
}

/** Sync settings are shared by tabs on one device, so switching them also notifies those tabs. */
export async function saveSyncConfig(value: unknown | null, expected?: SyncSnapshot): Promise<boolean> {
  const tx = (await db()).transaction(['kv', 'log'], 'readwrite'), kv = tx.objectStore('kv');
  const pending: Promise<unknown>[] = [];
  try {
    if (expected) {
      const current = await Promise.all([
        kv.get('group'), tx.objectStore('log').getAll(), kv.get('sync'), kv.get('session'), kv.get(DEMO_BACKUP),
      ]);
      if (JSON.stringify(current) !== JSON.stringify([expected.group, expected.log, expected.sync, expected.session, expected.demo])) {
        await tx.done; return false;
      }
    }
    pending.push(value === null ? kv.delete('sync') : kv.put(value, 'sync'));
    await Promise.all([...pending, tx.done]);
  } catch (error) { return abortWrites(tx, pending, error); }
  tell(); return true;
}

/**
 * Saves the entry and the session position in one transaction: both land or neither does.
 * Rejects when it fails, and also when another tab already used this entry number.
 */
export async function appendEntryWithSession(e: Entry, session: Session | null, scope?: AppendScope) {
  return append(e, session, scope);
}

async function append(e: Entry, session: Session | null | undefined, scope?: AppendScope) {
  const tx = (await db()).transaction(['kv', 'log'], 'readwrite');
  const kv = tx.objectStore('kv'), logs = tx.objectStore('log'), pending: Promise<unknown>[] = [];
  try {
    if (scope) {
      const [group, last, held] = await Promise.all([kv.get('group'), logs.openCursor(null, 'prev'), kv.get(DEMO_BACKUP)]);
      if (JSON.stringify(group) !== JSON.stringify(scope.group)
        || e.seq !== (last ? last.value.seq + 1 : 0) || e.prevHash !== (last?.value.hash ?? '0'.repeat(64))
        || (held !== undefined ? !scope.sampleOwner || scope.sampleOwner !== held.owner : scope.sampleOwner !== undefined)) {
        throw new BooksChangedError('books changed');
      }
    }
    pending.push(logs.add(e));
    if (session !== undefined) pending.push(session ? kv.put(session, 'session') : kv.delete('session'));
    await Promise.all([...pending, tx.done]);
  } catch (error) { return abortWrites(tx, pending, error); }
  tell();
}

export const appendLog = (e: Entry, scope?: AppendScope) => append(e, undefined, scope);
/** Key that holds the real books while the sample meeting runs. */
export const DEMO_BACKUP = 'demoBackup';

/** Claim sample playback and set aside the original books under the same write lock. */
export async function beginSampleBooks(group: Group, owner: string): Promise<boolean> {
  const tx = (await db()).transaction(['kv', 'log'], 'readwrite');
  const kv = tx.objectStore('kv'), logs = tx.objectStore('log'), pending: Promise<unknown>[] = [];
  try {
    const [held, original, log, session] = await Promise.all([kv.get(DEMO_BACKUP), kv.get('group'), logs.getAll(), kv.get('session')]);
    if (held !== undefined) { await tx.done; return false; }
    pending.push(kv.put({ owner, group: original ?? null, log, session: session ?? null }, DEMO_BACKUP));
    pending.push(logs.clear());
    pending.push(kv.put(group, 'group'));
    pending.push(kv.delete('session'));
    await Promise.all([...pending, tx.done]);
  } catch (error) { return abortWrites(tx, pending, error); }
  tell(); return true;
}

/** Restore a held snapshot atomically. Without an owner, recover an interrupted playback. */
export async function restoreSampleBooks(fallback: Group, owner?: string): Promise<boolean> {
  const tx = (await db()).transaction(['kv', 'log'], 'readwrite');
  const kv = tx.objectStore('kv'), logs = tx.objectStore('log'), pending: Promise<unknown>[] = [];
  try {
    const held = await kv.get(DEMO_BACKUP);
    if (held === undefined || (owner !== undefined && held.owner !== owner)) { await tx.done; return false; }
    pending.push(logs.clear());
    for (const e of held.log) pending.push(logs.add(e));
    pending.push(kv.put(held.group ?? fallback, 'group'));
    pending.push(held.session ? kv.put(held.session, 'session') : kv.delete('session'));
    pending.push(kv.delete(DEMO_BACKUP));
    await Promise.all([...pending, tx.done]);
  } catch (error) { return abortWrites(tx, pending, error); }
  tell(); return true;
}

/** Swap the books in one transaction. clearDemo also drops the books set aside for the sample meeting (a restore must win over them). */
export async function replaceAll(group: Group, log: Entry[], clearDemo = false) {
  const d = await db();
  const tx = d.transaction(['kv', 'log'], 'readwrite');
  // queue every write in the one transaction; waiting for each request in turn is slow with a long log
  const logs = tx.objectStore('log'), kv = tx.objectStore('kv');
  await Promise.all([
    logs.clear(), ...log.map((e) => logs.add(e)),
    kv.put(group, 'group'), kv.delete('session'), clearDemo ? kv.delete(DEMO_BACKUP) : null,
    tx.done,
  ]);
  tell();
}

/** Sync: take the books from another device in one transaction, keeping this device's place in the meeting. */
export async function adoptBooks(group: Group, log: Entry[], expectedHead?: string, expected?: { group: Group; sync: unknown }): Promise<boolean> {
  const tx = (await db()).transaction(['kv', 'log'], 'readwrite');
  const logs = tx.objectStore('log'), kv = tx.objectStore('kv'), pending: Promise<unknown>[] = [];
  try {
    const [last, currentGroup, currentSync, currentDemo] = await Promise.all([logs.openCursor(null, 'prev'), kv.get('group'), kv.get('sync'), kv.get(DEMO_BACKUP)]);
    if ((expectedHead !== undefined && (last?.value.hash ?? '0'.repeat(64)) !== expectedHead)
      || (expected && (currentDemo !== undefined || JSON.stringify(currentGroup) !== JSON.stringify(expected.group) || JSON.stringify(currentSync) !== JSON.stringify(expected.sync)))) {
      await tx.done;
      return false;
    }
    pending.push(logs.clear());
    for (const e of log) pending.push(logs.add(e));
    pending.push(kv.put(group, 'group'));
    await Promise.all([...pending, tx.done]);
  } catch (error) { return abortWrites(tx, pending, error); }
  tell();
  return true;
}

export interface SyncSnapshot { group?: Group; log: Entry[]; sync: unknown; session?: Session; demo: unknown }

/** Read only the controls when checking whether an in-flight sync request still belongs to these books. */
export async function loadSyncControl(): Promise<{ sync: unknown; demo: unknown }> {
  const tx = (await db()).transaction('kv', 'readonly');
  const [sync, demo] = await Promise.all([tx.store.get('sync'), tx.store.get(DEMO_BACKUP)]);
  await tx.done; return { sync, demo };
}

/** The books and join state as one snapshot, so a slow join can notice changes in another tab. */
export async function loadSyncSnapshot(): Promise<SyncSnapshot> {
  const tx = (await db()).transaction(['kv', 'log'], 'readonly'), kv = tx.objectStore('kv');
  const [group, log, sync, session, demo] = await Promise.all([
    kv.get('group'), tx.objectStore('log').getAll(), kv.get('sync'), kv.get('session'), kv.get(DEMO_BACKUP),
  ]);
  await tx.done;
  return { group, log, sync, session, demo };
}

/** Join replaces books, sync credentials and meeting position together, or changes nothing. */
export async function joinBooks(group: Group, log: Entry[], sync: unknown, session: Session | null, expected: SyncSnapshot, review?: { key: string; head: string }): Promise<boolean> {
  const tx = (await db()).transaction(['kv', 'log'], 'readwrite'), kv = tx.objectStore('kv'), logs = tx.objectStore('log');
  const pending: Promise<unknown>[] = [];
  try {
    const [oldGroup, oldLog, oldSync, oldSession, oldDemo] = await Promise.all([
      kv.get('group'), logs.getAll(), kv.get('sync'), kv.get('session'), kv.get(DEMO_BACKUP),
    ]);
    if (JSON.stringify([oldGroup, oldLog, oldSync, oldSession, oldDemo])
      !== JSON.stringify([expected.group, expected.log, expected.sync, expected.session, expected.demo])) {
      await tx.done; return false;
    }
    pending.push(logs.clear());
    for (const e of log) pending.push(logs.add(e));
    pending.push(kv.put(group, 'group'));
    pending.push(kv.put(sync, 'sync'));
    pending.push(session ? kv.put(session, 'session') : kv.delete('session'));
    pending.push(kv.delete(DEMO_BACKUP));
    if (review) pending.push(kv.put(review.head, review.key));
    await Promise.all([...pending, tx.done]);
  } catch (error) { return abortWrites(tx, pending, error); }
  tell(); return true;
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
