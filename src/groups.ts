import { openDB } from 'idb';
import { replay, type Entry, type Group } from './ledger';
import { seal } from './chain';
import { groupGrade, type Grade } from './features/grade';
import { defaultWatch } from './features/defaultWatch';

// Several groups on one phone: each has its own books (its own IndexedDB database), so a new group never
// touches another group's entries or hash chain. The first group keeps the original database name.
export interface Slot { id: string; name: string }
const LIST = 'sb-groups', CUR = 'sb-group';
export const MAIN = 'main';
export const dbName = (id: string) => (id === MAIN ? 'sangha-bol' : 'sangha-bol-g-' + id);

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };

export function listSlots(): Slot[] {
  try {
    const v = JSON.parse(read(LIST) ?? '[]');
    return Array.isArray(v) ? v.filter((s): s is Slot => !!s && typeof s.id === 'string' && typeof s.name === 'string') : [];
  } catch { return []; }
}
export function currentSlot(): string {
  const c = read(CUR);
  return c && (c === MAIN || listSlots().some((s) => s.id === c)) ? c : MAIN;
}
/** The database the app reads and writes now. */
export const currentDb = () => dbName(currentSlot());

/** Keeps the name shown in the group list in step with the group's books. */
export function rememberSlot(id: string, name: string) {
  const all = listSlots();
  const i = all.findIndex((s) => s.id === id);
  if (i >= 0 && all[i].name === name) return;
  if (i >= 0) all[i] = { id, name }; else all.push({ id, name });
  write(LIST, JSON.stringify(all));
}
function registerSlot(name: string, now: number): string {
  const selected = currentSlot();
  const id = now.toString(36);
  rememberSlot(selected, listSlots().find((s) => s.id === selected)?.name ?? '');
  rememberSlot(id, name);
  return id;
}
/** A fresh slot for a new group; it becomes the current one. */
export function addSlot(name: string, now = Date.now()): string {
  const id = registerSlot(name, now);
  write(CUR, id);
  return id;
}
async function seedDatabase(id: string, g: Group) {
  const d = await openDB(dbName(id), 1, { upgrade(x) { x.createObjectStore('kv'); x.createObjectStore('log', { keyPath: 'seq' }); } });
  try { await d.put('kv', g, 'group'); } finally { d.close(); }
}
/** Writes a new group into the selected slot's empty books. */
export async function seedSlot(g: Group) { await seedDatabase(currentSlot(), g); }
export const chooseSlot = (id: string) => write(CUR, id);
/** Adds a group and selects it only after its separate books contain the setup. */
export async function addSeededSlot(name: string, g: Group, now = Date.now()): Promise<string> {
  const id = registerSlot(name, now);
  await seedDatabase(id, g);
  chooseSlot(id);
  return id;
}

/** Every group saved on this phone, the sample one included, for the switcher beside the group name. */
export async function phoneGroups(): Promise<Slot[]> {
  const out: Slot[] = [];
  for (const id of [MAIN, ...listSlots().map((s) => s.id).filter((x) => x !== MAIN)]) {
    try {
      const d = await openDB(dbName(id), 1, { upgrade(x) { x.createObjectStore('kv'); x.createObjectStore('log', { keyPath: 'seq' }); } });
      try { const g = (await d.get('kv', 'group')) as Group | undefined; if (g) out.push({ id, name: g.name }); } finally { d.close(); }
    } catch { /* unreadable books stay out of the list */ }
  }
  return out;
}

/** Saves a ready group with its past meetings as a new slot, sealed into a fresh chain, and selects it. */
export async function addBooksSlot(g: Group, past: Entry[], now = Date.now()): Promise<string> {
  const log: Entry[] = [];
  for (const { hash: _h, prevHash: _p, seq: _s, ...body } of past) log.push(await seal(log, body));
  const id = registerSlot(g.name, now);
  const d = await openDB(dbName(id), 1, { upgrade(x) { x.createObjectStore('kv'); x.createObjectStore('log', { keyPath: 'seq' }); } });
  try { await d.put('kv', g, 'group'); for (const e of log) await d.put('log', e); } finally { d.close(); }
  chooseSlot(id);
  return id;
}

/** One line per group for the cluster resource person: read straight from each group's own books. */
export interface SlotSummary {
  id: string; name: string; members: number; meetings: number; lastDate: string | null;
  savings: number; loansOut: number; overdue: number; grade: Grade | null; open: boolean;
}

export function summarise(id: string, g: Group, log: Entry[]): SlotSummary {
  const { members, meetings } = replay(g, log);
  const live = g.members.filter((m) => !members[m.id]?.exited);
  const sum = (f: (id: string) => number) => live.reduce((a, m) => a + f(m.id), 0);
  const last = meetings[meetings.length - 1];
  return {
    id, name: g.name, members: live.length, meetings: meetings.length, lastDate: last?.date ?? null,
    savings: sum((x) => members[x].savingsTotal), loansOut: sum((x) => Math.max(0, members[x].loanOutstanding)),
    overdue: defaultWatch(g, log).length, grade: groupGrade(g, log)?.grade ?? null, open: !!last && !last.locked,
  };
}

/** The books of every real group saved on this phone; a group whose books cannot be read is left out. */
export async function allBooks(): Promise<{ id: string; group: Group; log: Entry[] }[]> {
  const ids = [MAIN, ...listSlots().map((s) => s.id).filter((x) => x !== MAIN)];
  const out: { id: string; group: Group; log: Entry[] }[] = [];
  for (const id of ids) {
    try {
      const d = await openDB(dbName(id), 1, { upgrade(x) { x.createObjectStore('kv'); x.createObjectStore('log', { keyPath: 'seq' }); } });
      try {
        const group = (await d.get('kv', 'group')) as Group | undefined;
        if (group && !group.sample) out.push({ id, group, log: (await d.getAll('log')) as Entry[] });
      } finally { d.close(); }
    } catch { /* unreadable books are not listed */ }
  }
  return out;
}
export const allSummaries = async (): Promise<SlotSummary[]> => (await allBooks()).map((b) => summarise(b.id, b.group, b.log));
