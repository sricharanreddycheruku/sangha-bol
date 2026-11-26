import { openDB } from 'idb';

// Extra keys in the same kv store as store.ts. Call only after loadAll() has created the database.
const db = () => openDB('sangha-bol', 1, { upgrade(d) { d.createObjectStore('kv'); d.createObjectStore('log', { keyPath: 'seq' }); } });

export async function getKV<T>(key: string): Promise<T | undefined> {
  const d = await db();
  try { return (await d.get('kv', key)) as T | undefined; } finally { d.close(); }
}

/** Today's date in the phone's own time zone, as YYYY-MM-DD (toISOString would give the UTC date). */
export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
