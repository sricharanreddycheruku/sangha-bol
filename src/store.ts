import { openDB, type IDBPDatabase } from 'idb';
import type { Entry, Group } from './ledger';

export interface Session { meetingId: string; step: 'rollcall' | 'turns' | 'loans' | 'close'; index: number }
export interface Settings { synonyms: string }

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
  return {
    group: (await d.get('kv', 'group')) as Group | undefined,
    session: (await d.get('kv', 'session')) as Session | undefined,
    settings: ((await d.get('kv', 'settings')) as Settings | undefined) ?? { synonyms: '' },
    log: (await d.getAll('log')) as Entry[],
  };
}
export const putKV = async (k: string, v: unknown) => guard((await db()).put('kv', v, k));
export const delKV = async (k: string) => (await db()).delete('kv', k);
export const appendLog = async (e: Entry) => guard((await db()).add('log', e));
/** Key that holds the real books while the sample meeting runs. */
export const DEMO_BACKUP = 'demoBackup';

/** Swap the books in one transaction. clearDemo also drops the books set aside for the sample meeting (a restore must win over them). */
export async function replaceAll(group: Group, log: Entry[], clearDemo = false) {
  const d = await db();
  const tx = d.transaction(['kv', 'log'], 'readwrite');
  await tx.objectStore('log').clear();
  for (const e of log) await tx.objectStore('log').add(e);
  await tx.objectStore('kv').put(group, 'group');
  await tx.objectStore('kv').delete('session');
  if (clearDemo) await tx.objectStore('kv').delete(DEMO_BACKUP);
  await tx.done;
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
