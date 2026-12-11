import { openDB } from 'idb';
import { LANGS, type Texts } from '../lang';
import { ui } from './uiStrings';
import { currentDb } from '../groups';

// Extra keys in the same kv store as store.ts. Call only after loadAll() has created the database.
const db = () => openDB(currentDb(), 1, { upgrade(d) { d.createObjectStore('kv'); d.createObjectStore('log', { keyPath: 'seq' }); } });

export async function getKV<T>(key: string): Promise<T | undefined> {
  const d = await db();
  try { return (await d.get('kv', key)) as T | undefined; } finally { d.close(); }
}

/** Today's date in the phone's own time zone, as YYYY-MM-DD (toISOString would give the UTC date). */
export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const PRIVATE_KEY = 'sb-private';
/** Private mode: balances and overdue lists are shown on screen but not said aloud to the room. Off unless set. */
export const privateOn = () => { try { return localStorage.getItem(PRIVATE_KEY) === '1'; } catch { return false; } };
export const setPrivateOn = (v: boolean) => { try { localStorage.setItem(PRIVATE_KEY, v ? '1' : '0'); } catch { /* private window */ } };
/** What to say for a balance or an overdue list: the words themselves, or "shown on the screen" in private mode. */
export const aloud = (tx: Texts): Texts => (privateOn() ? Object.fromEntries(LANGS.map((l) => [l, ui('privateSaid', l)])) as Texts : tx);
